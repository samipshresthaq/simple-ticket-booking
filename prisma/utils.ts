import type {ConcertEvent, Ticket} from '../shared/types'
export const DEFAULT_EVENT: ConcertEvent = {
  id: 'show-booking-2027',
  currency: 'USD',
};

/**
 * Generates the initial deterministic seat/ticket catalog for the event:
 *   - VIP ($100):       12 seats across balcony boxes A and B
 *   - Front Row ($50):  20 seats across orchestra rows A and B
 *   - GA ($10):         48 standing passes on the main floor
 */
export function buildInitialTickets(): Ticket[] {
  const tickets: Ticket[] = [];

  // VIP: 2 balcony rows x 6 seats = 12 tickets ($100 each)
  for (const row of ['A', 'B']) {
    for (let seat = 1; seat <= 6; seat++) {
      const seatPadded = String(seat).padStart(2, '0');
      tickets.push({
        id: `VIP-${row}${seatPadded}`,
        eventId: DEFAULT_EVENT.id,
        tier: 'VIP',
        section: 'VIP Box',
        rowLabel: `Box ${row}`,
        seatNumber: seat,
        priceUsd: 100,
        status: 'available',
        bookingId: null,
        bookedByName: null,
        bookedByCountry: null,
        bookedAt: null,
        version: 1,
      });
    }
  }

  // Front Row: 2 orchestra rows x 10 seats = 20 tickets ($50 each)
  for (const row of ['A', 'B']) {
    for (let seat = 1; seat <= 10; seat++) {
      const seatPadded = String(seat).padStart(2, '0');
      tickets.push({
        id: `FR-${row}${seatPadded}`,
        eventId: DEFAULT_EVENT.id,
        tier: 'FRONT_ROW',
        section: 'Front Row',
        rowLabel: `Row ${row}`,
        seatNumber: seat,
        priceUsd: 50,
        status: 'available',
        bookingId: null,
        bookedByName: null,
        bookedByCountry: null,
        bookedAt: null,
        version: 1,
      });
    }
  }

  // General Admission: 48 standing passes ($10 each)
  for (let pass = 1; pass <= 48; pass++) {
    const passPadded = String(pass).padStart(3, '0');
    tickets.push({
      id: `GA-${passPadded}`,
      eventId: DEFAULT_EVENT.id,
      tier: 'GA',
      section: 'General Admission',
      rowLabel: 'Floor',
      seatNumber: pass,
      priceUsd: 10,
      status: 'available',
      bookingId: null,
      bookedByName: null,
      bookedByCountry: null,
      bookedAt: null,
      version: 1,
    });
  }

  return tickets;
}