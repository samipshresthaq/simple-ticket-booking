import { Scalars } from '@prisma/orm-framework/components/runtime';
import { Models } from '../../prisma/contract';
import { Ticket, TicketStatus, TicketTier } from '../../shared/types';

export function mapTicket(row: Scalars<Models.public_Ticket>): Ticket {
  return {
    id: row.id,
    eventId: row.eventId,
    tier: row.tier as TicketTier,
    section: row.section,
    rowLabel: row.rowLabel,
    seatNumber: row.seatNumber,
    priceUsd: Number(row.priceUsd),
    status: row.status as TicketStatus,
    bookingId: row.bookingId,
    bookedByName: row.bookedByName,
    bookedByCountry: row.bookedByCountry,
    bookedAt: row.bookedAt ? row.bookedAt.toISOString() : null,
    version: row.version,
  };
}