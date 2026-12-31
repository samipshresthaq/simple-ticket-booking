import { Scalars } from '@prisma/orm-framework/components/runtime';
import { Models } from '../../prisma/contract';
import { BookingRecord, Ticket, TicketStatus, TicketTier } from '../../shared/types';

export function mapTicket(row: Scalars<Models.public_Ticket>): Ticket {
  return {
    id: row.id,
    eventId: row.eventId,
    tier: row.tier as TicketTier,
    seatNumber: row.seatNumber,
    priceUsd: Number(row.price),
    status: row.status as TicketStatus,
  };
}

export function mapBooking(row: Scalars<Models.public_Booking>): BookingRecord {
  const ticketIds = Array.isArray(row.ticketIds) ? (row.ticketIds as string[]) : [];
  const rawTiers =
    row.tierCounts && typeof row.tierCounts === 'object' && !Array.isArray(row.tierCounts)
      ? (row.tierCounts as Partial<Record<TicketTier, number>>)
      : {};

  return {
    id: row.id,
    eventId: row.eventId,
    ticketIds,
    buyerId: row.buyerId,
    totalUsd: Number(row.totalUsd),
    currency: 'USD',
    paymentStatus: row.paymentStatus as 'succeeded' | 'failed',
    status: row.status as 'confirmed' | 'cancelled',
    idempotencyKey: row.idempotencyKey,
    createdAt: row.createdAt.toISOString(),
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
  };
}

export class StoreError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly conflictingTicketIds?: string[];

  constructor(
    message: string,
    statusCode: number,
    code: string,
    conflictingTicketIds?: string[],
  ) {
    super(message);
    this.name = "StoreError";
    this.statusCode = statusCode;
    this.code = code;
    this.conflictingTicketIds = conflictingTicketIds;
  }
}