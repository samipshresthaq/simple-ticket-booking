export type TicketTier = "VIP" | "FRONT_ROW" | "GA";

export type TicketStatus = "available" | "booked";

export type PaymentSimulation = "success" | "failure";

export interface ConcertEvent {
  id: string;
  currency: "USD";
}

export interface Ticket {
  id: string;
  eventId: string;
  tier: TicketTier;
  seatNumber: number;
  priceUsd: number;
  status: TicketStatus;
}

export interface TicketResponse {
  event: ConcertEvent;
  tickets: Ticket[];
}

export interface CreateBookingInput {
  ticketIds: string[];
  buyerId: string;
  simulatePayment: PaymentSimulation;
  idempotencyKey?: string;
}

export interface CreateBookingResult {
  booking: BookingRecord;
  tickets: Ticket[];
  replayed: boolean;
}

export interface BookingRecord {
  id: string;
  eventId: string;
  buyerId: string;
  ticketIds: string[];
  totalUsd: number;
  currency: "USD";
  paymentStatus: "succeeded" | "failed";
  status: "confirmed" | "cancelled";
  idempotencyKey: string | null;
  createdAt: string;
  cancelledAt: string | null;
}
