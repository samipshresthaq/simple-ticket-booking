import crypto from "node:crypto";
import { db } from "../../prisma/db";
import {
  BookingRecord,
  TicketResponse,
  CreateBookingInput,
  CreateBookingResult,
  TicketTier,
} from "../../shared/types";
import { mapBooking, mapTicket, StoreError } from "../store/utils";
import { DEFAULT_EVENT } from "../../prisma/utils";
import { Models } from "../../prisma/contract";
import { Scalars } from "@prisma/orm-framework/components/runtime";
import { BigNumber } from "@prisma/orm-framework/type-implementations/big-number";
import { IsolationLevel } from "@prisma/orm-postgres/runtime";

function isPrismaSqlState(error: unknown, sqlState: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as {
    kind?: unknown;
    sqlState?: unknown;
    code?: unknown;
    cause?: unknown;
  };
  if (candidate.kind === "sql_query" && candidate.sqlState === sqlState) {
    return true;
  }
  if (candidate.sqlState === sqlState || candidate.code === sqlState) {
    return true;
  }
  if (typeof candidate.cause === "object" && candidate.cause !== null) {
    return isPrismaSqlState(candidate.cause, sqlState);
  }
  return false;
}

export const getTickets = async (): Promise<TicketResponse> => {
  if (!db) {
    throw new Error("DB connection failed");
  }

  const rows = await db.orm.public.Ticket.orderBy((u) => u.id.asc()).all();
  const allTickets = rows.map(mapTicket);

  return {
    event: DEFAULT_EVENT,
    tickets: allTickets,
  };
};

export async function resetBookings(): Promise<void> {
  db.transaction(
    async (tx) => {
      // reset all booked tickets
      await tx.orm.public.Ticket.where({ status: "booked" }).updateAll((n) => ({
        status: "available",
      }));

      // delete all active bookings
      await tx.orm.public.ActiveBookingTicket.where((u) =>
        u.reservedAt.isNotNull(),
      ).deleteAll();

      // delete all bookings entry
      await tx.orm.public.Booking.where((u) => u.id.isNotNull()).deleteAll();
    },
    {
      isolationLevel: IsolationLevel.Serializable,
    },
  );
}

export async function getBookings(limit = 50): Promise<BookingRecord[]> {
  const safeLimit = Math.max(1, Math.min(limit, 200));
  const rows = await db.orm.public.Booking.orderBy((item) =>
    item.createdAt.desc(),
  )
    .limit(safeLimit)
    .all();
  return rows.map(mapBooking);
}

export async function createBooking(
  input: CreateBookingInput,
): Promise<CreateBookingResult> {
  const idempotencyKey = input.idempotencyKey?.trim() || null;
  const requestedIds = Array.from(
    new Set(input.ticketIds.map((id) => id.trim()).filter(Boolean)),
  ).sort();

  // Retry transient PostgreSQL serialization failures (SQLSTATE 40001) up to 3 times.
  // Explicit seat conflicts (409), missing seats (404), and payment declines (402) never retry.
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await executeBookingTransaction(
        input,
        requestedIds,
        idempotencyKey,
      );
    } catch (error) {
      if (error instanceof StoreError) {
        throw error;
      }
      if (isPrismaSqlState(error, "23505")) {
        // If an identical idempotency key raced concurrently, return the committed receipt.
        if (idempotencyKey) {
          const existing = await db.orm.public.Booking.whereUnique({
            idempotencyKey,
          }).first();
          if (existing) {
            const booking = mapBooking(existing);
            const ticketRows = await db.orm.public.Ticket.where((t) =>
              t.id.in(booking.ticketIds),
            )
              .orderBy((item) => item.id.asc())
              .all();
            return {
              booking,
              tickets: ticketRows.map(mapTicket),
              replayed: true,
            };
          }
        }
        throw new StoreError(
          "Seat was already booked by a concurrent transaction.",
          409,
          "TICKET_CONFLICT",
          requestedIds.length > 0 ? requestedIds : undefined,
        );
      }
      if (isPrismaSqlState(error, "40001") && attempt < maxAttempts) {
        continue;
      }
      if (isPrismaSqlState(error, "40001")) {
        throw new StoreError(
          "High booking contention on selected seats. Please try again.",
          409,
          "TICKET_CONFLICT",
        );
      }
      throw error;
    }
  }

  throw new StoreError(
    "Unable to complete booking due to contention.",
    409,
    "TICKET_CONFLICT",
  );
}

async function executeBookingTransaction(
  input: CreateBookingInput,
  requestedIds: string[],
  idempotencyKey: string | null,
): Promise<CreateBookingResult> {
  return db.transaction(
    async (tx) => {
      // 1. Check idempotency key inside transaction.
      if (idempotencyKey) {
        const existing = await tx.orm.public.Booking.where({
          idempotencyKey,
        }).first();
        if (existing) {
          const booking = mapBooking(existing);
          const ticketRows = await tx.orm.public.Ticket.where((t) =>
            t.id.in(booking.ticketIds),
          )
            .orderBy((item) => item.id.asc())
            .all();
          return {
            booking,
            tickets: ticketRows.map(mapTicket),
            replayed: true,
          };
        }
      }

      // 2. Explicit seat selection in sorted ID order to prevent deadlocks.
      const selectedRows: Scalars<Models.public_Ticket>[] =
        await tx.orm.public.Ticket.where((t) => t.id.in(requestedIds))
          .orderBy((item) => item.id.asc())
          .all();

      // Verify that selected seats are valid
      const ticketIds = selectedRows.map((r) => r.id).sort();
      const foundIds = new Set(ticketIds);
      const missing = requestedIds.filter((id) => !foundIds.has(id));
      if (missing.length > 0) {
        throw new StoreError(
          `Unknown ticket ID(s): ${missing.join(", ")}.`,
          404,
          "TICKET_NOT_FOUND",
          missing,
        );
      }

      // Verify that selected seats are availalble
      const unavailable = selectedRows
        .filter((r) => r.status !== "available")
        .map((r) => r.id);
      if (unavailable.length > 0) {
        throw new StoreError(
          `Seat(s) already booked by another guest: ${unavailable.join(", ")}.`,
          409,
          "TICKET_CONFLICT",
          unavailable,
        );
      }

      // 3. Create booking, enforce unique active ownership, and conditionally claim tickets.
      const bookingId = `BK-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
      const tierCounts: Record<TicketTier, number> = {
        VIP: 0,
        FRONT_ROW: 0,
        GA: 0,
      };
      let totalUsd = 0;

      for (const row of selectedRows) {
        tierCounts[row.tier as TicketTier] += 1;
        totalUsd += Number(row.price);
      }

      const createdBooking = await tx.orm.public.Booking.create({
        id: bookingId,
        eventId: DEFAULT_EVENT.id,
        buyerId: input.buyerId,
        ticketIds,
        tierCounts,
        totalUsd: BigNumber(totalUsd),
        currency: "USD",
        paymentStatus:
          input.simulatePayment === "failure" ? "failed" : "succeeded",
        status: input.simulatePayment === "failure" ? "cancelled" : "confirmed",
        idempotencyKey,
      });

      // 4. Simulated payment decline throws to roll back the entire transaction.
      // Normally payment will be validated before adding the booking to table
      // But for demo, if the payment fails, the transaction is rolled back
      if (input.simulatePayment === "failure") {
        throw new StoreError(
          "Simulated payment declined. Transaction rolled back — no tickets were reserved.",
          402,
          "PAYMENT_FAILED",
          ticketIds,
        );
      }

      await tx.orm.public.ActiveBookingTicket.createAll(
        ticketIds.map((ticketId) => ({
          ticketId,
          bookingId,
        })),
      );

      // Update tickets status to booked
      const claimed = await tx.orm.public.Ticket.where((t) =>
        t.id.in(ticketIds),
      )
        .where({ status: "available" })
        .updateAll((n) => ({
          status: "booked",
        }));

      if (claimed.length !== ticketIds.length) {
        throw new StoreError(
          "One or more tickets changed state during checkout.",
          409,
          "TICKET_CONFLICT",
          ticketIds,
        );
      }

      const updatedRows = await tx.orm.public.Ticket.where((n) =>
        n.id.in(ticketIds),
      )
        .orderBy((n) => n.id.asc())
        .all();

      return {
        booking: mapBooking(createdBooking),
        tickets: updatedRows.map(mapTicket),
        replayed: false,
      };
    },
    {
      isolationLevel: IsolationLevel.Serializable,
    },
  );
}
