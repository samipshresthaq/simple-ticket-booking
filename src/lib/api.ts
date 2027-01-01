import type { TicketResponse, BookingRecord, Ticket, CreateBookingInput, PaymentSimulation, ProcessPaymentResult } from "../../shared/types";

export class ApiError extends Error {
  public readonly code?: string;
  public readonly conflictingTicketIds?: string[];

  constructor(
    message: string,
    code?: string,
    conflictingTicketIds?: string[]
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.conflictingTicketIds = conflictingTicketIds;
  }
}

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `API Request failed (${response.status}).`,
      typeof data.code === 'string' ? data.code : undefined,
      Array.isArray(data.conflictingTicketIds)
        ? (data.conflictingTicketIds as string[])
        : undefined
    );
  }
  return data as T;
}

export async function fetchTicket(): Promise<TicketResponse> {
  const qs = new URLSearchParams();
  const query = qs.toString();
  const res = await fetch(`/api/tickets${query ? `?${query}` : ''}`);
  return parseJsonOrThrow<TicketResponse>(res);
}

export async function fetchBookings(limit = 50): Promise<{
  bookings: BookingRecord[];
  engine: 'postgres';
}> {
  const res = await fetch(`/api/bookings?limit=${encodeURIComponent(String(limit))}`);
  return parseJsonOrThrow(res);
}

export async function createBooking(
  input: CreateBookingInput
): Promise<{ booking: BookingRecord; tickets: Ticket[]; replayed: boolean }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (input.idempotencyKey) {
    headers['Idempotency-Key'] = input.idempotencyKey;
  }
  const res = await fetch('/api/bookings', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow(res);
}

export async function payBooking(
  bookingId: string,
  simulatePayment: PaymentSimulation
): Promise<ProcessPaymentResult> {
  const res = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ simulatePayment }),
  });
  return parseJsonOrThrow<ProcessPaymentResult>(res);
}

export async function cancelBooking(bookingId: string): Promise<{
  booking: BookingRecord;
  releasedTicketIds: string[];
}> {
  const res = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, {
    method: 'POST',
  });
  return parseJsonOrThrow(res);
}

export async function resetBookings(): Promise<TicketResponse> {
  const res = await fetch('/api/reset-bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: true }),
  });
  return parseJsonOrThrow<TicketResponse>(res);
}