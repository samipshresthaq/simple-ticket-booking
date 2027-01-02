# Ticket Booking System

An end-to-end concert ticket booking system built with **React + TypeScript** on the frontend and **Node.js + Express + TypeScript + Prisma ORM** backed directly by **PostgreSQL**.

---

## Local Development with Docker & PostgreSQL

### Run Full Stack (Postgres 16 + Prisma Migrate + App)

```bash
# 1. Start Postgres, apply Prisma migrations, and boot the app
docker compose up --build
```

- Pass `-- --reset` to wipe bookings and re-seed fresh inventory: `npm run db:seed -- --reset`
- App & API: `http://localhost:3000`
- Health check: `http://localhost:3000/api/health`
- PostgreSQL: `localhost:5432`

### Run Postgres in Docker + App Locally (Separate Server & Client)

```
Create a .env file by copying .env.example file
```

```bash
docker compose up -d db
bun install
bun db:generate
bun db:migrate
bun db:seed

# Terminal 1 — Backend API (http://localhost:3001)
bun dev:server

# Terminal 2 — Frontend UI (http://localhost:3000, proxies /api to :3001)
bun dev:client
```

Production build & start scripts can also be run separately:
- `bun build` (runs both)
- `bun start:server` (starts the server)
- `bun start:client` (starts the client)

*(Tables and initial ticket data are never created or seeded automatically on server boot. If `DATABASE_URL` and `PGHOST` are unset, the API server returns HTTP `503` on booking routes until PostgreSQL is configured.)*

### Summary

#### Ticket booking flow
- User books the ticket
- The ticket status is set to pending immediately with an valid until time of 10 mins so that the ticket row is locked by db transaction
- Various validation are done to make sure the ticket is available for booking and a new booking entry is created in the table using db transactions
- The ticket is now reserved by user with payment window of 10 mins, the ticket is only booked after the payment is succesful
- A payment model UI is displayed to simulate payment, where user can simulate payment success, failure or cancel the booking
- If the payment is success, the ticket status is updated to booked and booking status and payment status are updated as confirmed and success
- If the payment is not successful or cancelled, the ticket status is set available and and booking is cancelled. The entry from active booking ticket is removed as well.
- If the payment is done after the payment window timeout, the payment is marked as failed as well.

#### Decisions
- Use of a unique Idempotency-Key header to prevent double booking
- Use of db transacactions when booking the tickets for immediate ticket locks
- Using ticket validity so that when user leaves the page after booking ticekts without payment, the ticket is available again after specific time limit.
  - With ticket validity implemented, a small logic in `mapTicket` funcion marks the ticket available without any worker or cron job cleanup.
- Use of SSE events for live updates on connected clients
- Basic UI/UX to prohibit user from booking reserved or booked tikcets

#### Tradeoffs
- Need of use of worker or cron job that cleanups the expired pending tickets to make them available again for users.
  - Also, if a cron job never executes or worker crashes, the user may not be able to book expired ticket again.
  - The worker is reponsible for removing ActiveBookingTicket which is created when a ticket is booked before payment. (for now creating ActiveBookingTicket is commented out on code, so that expired ticket can be booked by users)
- The db transaction logic after payment might be comlex depending upon the payment strategy used eg: payment api vs stripe sdk
  - If the payment is done using api call, then we need to verify everything before making the api call, and then continue updating the db in antoher db transaction after payment call is resolved
  - If stripe payment sdk is used, we need to verify everything before issue stripe payment. The stripe has min of 30 min payment window so any less than that needs custom logic to cancel the payment or expire the payment session using the cron job or issue a refund
- Need to manage additional logic for SSE

---

#### Consistency & Concurrency

##### Race condition
- The app uses database transaction and immediately update the reserveed tickets to inprogress. This locks the corresponding ticket rows that will prevent other concurrent transaction from updating the ticket.

##### Atomic inventory update

Every ticket claim in `executeBookingTransaction` function in `db.service.ts` performs a conditional update count constrained to `status = 'available'`:

- If the affected row count (`claimed.count`) does **not** equal the exact number of requested tickets, the transaction throws a `StoreError` (`409 Conflict`), rolling back every change made inside that transaction.
- No application-level read-modify-write loop can ever overwrite another buyer's reservation.

##### Database transaction

All state-mutating operations run inside a PostgreSQL transaction via Prisma 8:

```ts
IsolationLevel.Serializable
```

Four layers work together to prevent both double-bookings and deadlocks:

1. **Serializable isolation (`40001`):** PostgreSQL detects read/write serialization anomalies between concurrent transactions. On SQLSTATE `40001`, `db.service.ts` automatically retries up to **3 bounded attempts** before returning HTTP `409 Conflict`.
2. **Deterministic sorted lock order:** Requested `ticketIds` are sorted lexicographically before acquisition so two overlapping multi-seat requests (e.g., `[A, B]` and `[B, A]`) always lock rows in the same order, eliminating circular deadlocks.
3. **Defense-in-depth PK guard (`23505`):** `active_booking_tickets` uses `ticket_id` as its `PRIMARY KEY`. Even if an application bug bypassed the conditional update, PostgreSQL physically rejects a second active owner with SQLSTATE `23505`, mapped cleanly to HTTP `409 Conflict`.(Commented out for now to allow user to book payment time expired tickets.)
4. **Atomic rollback:** If any step fails—insufficient seats, PK violation, or direct-mode simulated payment failure (`402`)—the entire transaction rolls back cleanly with zero orphaned holds or partial bookings.

##### Idempotency

Network timeouts and double-clicks on global connections must not create duplicate holds or double-charge a buyer:

- Clients send an `Idempotency-Key` HTTP header (or `idempotencyKey` body field).
- `bookings.idempotency_key` carries a database-level `UNIQUE` constraint.
- If a retry arrives with the same key, the store detects the existing booking (or catches SQLSTATE `23505` on concurrent identical requests) and returns the original booking record with HTTP `200` and `replayed: true`.
A new Idempotency-Key is created on every booking api call.

