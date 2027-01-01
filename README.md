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
