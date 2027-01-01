import { Scalars } from "@prisma/orm-framework/components/runtime";
import { Models } from "../../prisma/contract";
import {
  BookingRecord,
  BookingStatus,
  PaymentStatus,
  Ticket,
  TicketStatus,
  TicketTier,
} from "../../shared/types";

export function mapTicket(
  row: Scalars<Models.public_Ticket>,
  now?: Date,
): Ticket {
  let availability: TicketStatus = row.status as TicketStatus;

  //TODO: For now this is temporary fix,
  // we need a worker that will check the expiry and update the ticket status accordingly
  if (
    row.validUntil &&
    now &&
    availability === "reserved" &&
    row.validUntil < now
  ) {
    availability = "available";
  }

  return {
    id: row.id,
    eventId: row.eventId,
    tier: row.tier as TicketTier,
    seatNumber: row.seatNumber,
    priceUsd: Number(row.price),
    status: availability,
  };
}

export function mapBooking(row: Scalars<Models.public_Booking>): BookingRecord {
  const ticketIds = Array.isArray(row.ticketIds)
    ? (row.ticketIds as string[])
    : [];

  return {
    id: row.id,
    eventId: row.eventId,
    ticketIds,
    buyerId: row.buyerId,
    totalUsd: Number(row.totalUsd),
    currency: "USD",
    paymentStatus: row.paymentStatus as PaymentStatus,
    status: row.status as BookingStatus,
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
