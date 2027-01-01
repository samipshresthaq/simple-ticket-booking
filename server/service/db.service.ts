import crypto from "node:crypto";
import { db } from "../../prisma/db";
import {
  BookingRecord,
  TicketResponse,
  CreateBookingInput,
  CreateBookingResult,
  TicketTier,
  PaymentSimulation,
  ProcessPaymentResult,
} from "../../shared/types";
import { mapBooking, mapTicket, StoreError } from "../store/utils";
import { DEFAULT_EVENT } from "../../prisma/utils";
import { Models } from "../../prisma/contract";
import { Scalars } from "@prisma/orm-framework/components/runtime";
import { BigNumber } from "@prisma/orm-framework/type-implementations/big-number";
import { IsolationLevel } from "@prisma/orm-postgres/runtime";
import { and, not, or } from "@prisma/orm-family-sql/orm-client";

const VALID_UNITL = 10 * 60 * 1000; // 10 minutes validity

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
  const now = new Date();

  const rows = await db.orm.public.Ticket.orderBy((u) => u.id.asc()).all();
  const allTickets = rows.map((row) => mapTicket(row, now));

  return {
    event: DEFAULT_EVENT,
    tickets: allTickets,
  };
};

export const getTicketsByID = async (idList: string[]): Promise<TicketResponse> => {
  if (!db) {
    throw new Error("DB connection failed");
  }
  const now = new Date();

  const rows = await db.orm.public.Ticket.where((u) => u.id.in(idList)).all();
  const allTickets = rows.map((row) => mapTicket(row, now));

  return {
    event: DEFAULT_EVENT,
    tickets: allTickets,
  };
};

export async function resetBookings(): Promise<void> {
  db.transaction(
    async (tx) => {
      // reset all booked tickets
      await tx.orm.public.Ticket.where((t) =>
        not(t.status.eq("available")),
      ).updateAll({
        status: "available",
        validUntil: null,
      });

      // delete all active bookings
      // await tx.orm.public.ActiveBookingTicket.where((u) =>
      //   u.reservedAt.isNotNull(),
      // ).deleteAll();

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
              tickets: ticketRows.map((t) => mapTicket(t)),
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
            tickets: ticketRows.map((row) => mapTicket(row)),
            replayed: true,
          };
        }
      }
      const dbNow = tx.raw.sql`now()`.returns("pg/timestamptz-date@1");
      const serverNow = new Date();

      const selectedRows: Scalars<Models.public_Ticket>[] =
        await tx.orm.public.Ticket.where((t) => t.id.in(requestedIds))
          .orderBy((item) => item.id.asc())
          .all();

      // For debugging update query
      // const plan = db.sql.public.tickets
      //   .select("id")
      //   .where((t, fns) =>
      //     fns.and(
      //       fns.in(t.id, requestedIds),
      //       fns.or(
      //         fns.eq(t.status, "available"),
      //         fns.and(
      //           fns.eq(t.status, "reserved"),
      //           fns.lt(t.valid_until, dbNow),
      //         ),
      //       ),
      //     ),
      //   )
      //   .build();

      // const { sql, params } = tx.toSql(plan);
      // console.log("SQL:", sql);
      // console.log("Params:", params);

      // 2. Update tickets status to lock them
      const claimed = await tx.orm.public.Ticket.where((t) =>
        t.id.in(requestedIds),
      )
        .where((t) =>
          or(
            t.status.eq("available"),
            and(t.status.eq("reserved")),
            t.validUntil.lt(dbNow),
          ),
        )
        .updateAll({
          status: "reserved",
          validUntil: new Date(Date.now() + VALID_UNITL),
        });

      if (claimed.length !== requestedIds.length) {
        throw new StoreError(
          "One or more tickets changed state during checkout.",
          409,
          "TICKET_CONFLICT",
          requestedIds,
        );
      }

      // 3. Explicit seat selection in sorted ID order to prevent deadlocks.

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
        .filter(
          (r) =>
            r.status === "booked" ||
            (r.status === "reserved" &&
              r.validUntil &&
              r.validUntil > serverNow),
        )
        .map((r) => r.id);
      if (unavailable.length > 0) {
        throw new StoreError(
          `Seat(s) already booked by another guest: ${unavailable.join(", ")}.`,
          409,
          "TICKET_CONFLICT",
          unavailable,
        );
      }

      // 4. Create booking, enforce unique active ownership, and conditionally claim tickets.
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
        paymentStatus: "pending",
        status: "inProgress",
        idempotencyKey,
      });

      // If user does not pay and is stale, this will prevent user from buying the ticket
      // await tx.orm.public.ActiveBookingTicket.createAll(
      //   ticketIds.map((ticketId) => ({
      //     ticketId,
      //     bookingId,
      //   })),
      // );

      const updatedRows = await tx.orm.public.Ticket.where((n) =>
        n.id.in(ticketIds),
      )
        .orderBy((n) => n.id.asc())
        .all();

      return {
        booking: mapBooking(createdBooking),
        tickets: updatedRows.map((row) => mapTicket(row)),
        replayed: false,
      };
    },
    {
      isolationLevel: IsolationLevel.Serializable,
    },
  );
}

export async function payBooking(
  bookingId: string,
  simulatePayment: PaymentSimulation,
): Promise<ProcessPaymentResult> {
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await db.transaction(
        async (tx) => {
          const now = new Date();

          // Verify the booking exists for payment
          const existing = await tx.orm.public.Booking.where({
            id: bookingId,
          }).first();
          if (!existing) {
            throw new StoreError(
              `Booking ${bookingId} was not found.`,
              404,
              "BOOKING_NOT_FOUND",
            );
          }

          // If payment is already confirmed return the object
          if (existing.status === "confirmed") {
            return {
              booking: mapBooking(existing),
              paid: true,
              expired: false,
              alreadyConfirmed: true,
              releasedTicketIds: [],
            };
          }

          // If payment is already cancelled return error
          if (existing.status === "cancelled") {
            throw new StoreError(
              "This hold was already cancelled and its seats were released.",
              409,
              "HOLD_CANCELLED",
            );
          }

          const ticketIds = Array.isArray(existing.ticketIds)
            ? [...(existing.ticketIds as string[])].sort()
            : [];

          const getTicketExpiry = await tx.orm.public.Ticket.select(
            "validUntil",
          )
            .where({ id: ticketIds[0] })
            .first();

          // Check if ticket payment window has expired and response accordingly
          if (
            getTicketExpiry?.validUntil &&
            getTicketExpiry.validUntil.getTime() <= now.getTime()
          ) {
            if (existing.status === "inProgress") {
              // await tx.orm.public.ActiveBookingTicket.where({
              //   bookingId,
              // }).deleteAndCount();
              if (ticketIds.length > 0) {
                await tx.orm.public.Ticket.where((t) =>
                  and(t.id.in(ticketIds)),
                ).updateAndCount({
                  status: "available",
                  validUntil: null,
                });
              }
              const expiredBooking = await tx.orm.public.Booking.where({
                id: bookingId,
              }).updateFirst({
                status: "cancelled",
                paymentStatus: "failed",
                cancelledAt: now,
              });
              return {
                booking: mapBooking(expiredBooking ?? existing),
                paid: false,
                expired: true,
                releasedTicketIds: ticketIds,
              };
            }
            return {
              booking: mapBooking(existing),
              paid: false,
              expired: true,
              releasedTicketIds: [],
            };
          }

          // Payment failure simulation that releases the pending tickets
          if (simulatePayment === "failure") {
            // await tx.orm.public.ActiveBookingTicket.where({
            //   bookingId,
            // }).deleteAndCount();
            if (ticketIds.length > 0) {
              await tx.orm.public.Ticket.where((t) =>
                and(t.id.in(ticketIds)),
              ).updateAndCount({
                status: "available",
                validUntil: null,
              });
            }
            const failedBooking = await tx.orm.public.Booking.where({
              id: bookingId,
            }).updateFirst({
              status: "cancelled",
              paymentStatus: "failed",
              cancelledAt: now,
            });
            return {
              booking: mapBooking(failedBooking ?? existing),
              paid: false,
              expired: false,
              releasedTicketIds: ticketIds,
            };
          }

          // Payment succeeded: promote pending hold to confirmed booking.
          const promotedCount =
            ticketIds.length > 0
              ? await tx.orm.public.Ticket.where((t) =>
                  and(t.id.in(ticketIds), t.status.eq("reserved")),
                ).updateAndCount({
                  status: "booked",
                  validUntil: null,
                })
              : 0;

          if (promotedCount !== ticketIds.length) {
            throw new StoreError(
              "Held seats are no longer available for confirmation.",
              409,
              "TICKET_CONFLICT",
              ticketIds,
            );
          }

          const confirmedBooking = await tx.orm.public.Booking.where({
            id: bookingId,
          }).updateFirst({
            status: "confirmed",
            paymentStatus: "success",
          });

          if (!confirmedBooking) {
            throw new StoreError(
              `Booking ${bookingId} was not found.`,
              404,
              "BOOKING_NOT_FOUND",
            );
          }

          return {
            booking: mapBooking(confirmedBooking),
            paid: true,
            expired: false,
            releasedTicketIds: [],
          };
        },
        { isolationLevel: IsolationLevel.Serializable },
      );
    } catch (error) {
      if (error instanceof StoreError) {
        throw error;
      }
      if (isPrismaSqlState(error, "40001") && attempt < maxAttempts) {
        continue;
      }
      throw error;
    }
  }

  throw new StoreError(
    "Unable to process payment due to contention.",
    409,
    "TICKET_CONFLICT",
  );
}

export async function cancelBooking(
  bookingId: string,
): Promise<{ booking: BookingRecord; releasedTicketIds: string[] }> {
  return db.transaction(
    async (tx) => {
      const existing = await tx.orm.public.Booking.where({
        id: bookingId,
      }).first();
      if (!existing) {
        throw new StoreError(
          `Booking ${bookingId} was not found.`,
          404,
          "BOOKING_NOT_FOUND",
        );
      }
      if (existing.status === "cancelled") {
        return { booking: mapBooking(existing), releasedTicketIds: [] };
      }

      const ticketIds = Array.isArray(existing.ticketIds)
        ? [...(existing.ticketIds as string[])].sort()
        : [];

      // await tx.orm.public.ActiveBookingTicket.where({
      //   bookingId,
      // }).deleteAndCount();

      if (ticketIds.length > 0) {
        await tx.orm.public.Ticket.where((t) =>
          and(t.id.in(ticketIds)),
        ).updateAndCount({
          status: "available",
          validUntil: null,
        });
      }

      const updatedBooking = await tx.orm.public.Booking.where({
        id: bookingId,
      }).updateFirst({
        status: "cancelled",
        paymentStatus:
          existing.status === "inProgress" ? "failed" : existing.paymentStatus,
        cancelledAt: new Date(),
      });

      if (!updatedBooking) {
        throw new StoreError(
          `Booking ${bookingId} was not found.`,
          404,
          "BOOKING_NOT_FOUND",
        );
      }

      return {
        booking: mapBooking(updatedBooking),
        releasedTicketIds: ticketIds,
      };
    },
    {
      isolationLevel: IsolationLevel.Serializable,
    },
  );
}
