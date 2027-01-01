import { BigNumber } from "@prisma/orm-postgres/runtime";
import { db } from "./db.ts";
import { buildInitialTickets } from "./utils";
import { all } from "@prisma/orm-family-sql/orm-client";
import { TicketStatus } from "../shared/types.ts";

const shouldReset = process.argv.includes("--reset");

async function main() {
  if (!db) {
    throw new Error("DB connection failed");
  }

  const initialTickets = buildInitialTickets();

  const mappedTickets = initialTickets.map((ticket) => ({
    id: ticket.id,
    eventId: ticket.eventId,
    tier: ticket.tier,
    seatNumber: ticket.seatNumber,
    price: BigNumber(ticket.priceUsd),
    status: "available" as TicketStatus,
  }));

  if (shouldReset) {
    await db.transaction(async (tx) => {
      const existing = await tx.orm.public.Ticket.select("id").all();
      if (existing.length > 0) {
        console.log("Database already seeded, skipping.");
        return;
      }

      await tx.orm.public.ActiveBookingTicket.where(all()).deleteAll();
      await tx.orm.public.Booking.where(all()).deleteAll();
      await tx.orm.public.Ticket.where(all()).deleteAll();
      await tx.orm.public.Ticket.createAll(mappedTickets);
    });
    console.log(`Reset and seeded ${initialTickets.length} tickets.`);
  } else {
    await db.transaction(async (tx) => {
      const result = await tx.orm.public.Ticket.createAll(mappedTickets, { onConflict: 'skip' });

      console.log(
        `Seed complete: inserted ${result.length} new ticket(s) (${initialTickets.length} total catalog items).`,
      );
    });
  }
}

main()
  .catch((e) => {
    console.error("Seed failed, rolled back:", e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.close();
  });
