export type TicketTier = 'VIP' | 'FRONT_ROW' | 'GA';

export type TicketStatus = 'available' | 'booked';

export type PaymentSimulation = 'success' | 'failure';

export interface ConcertEvent {
  id: string;
  currency: 'USD';
}

export interface TierSummary {
  tier: TicketTier;
  label: string;
  shortLabel: string;
  description: string;
  priceUsd: number;
  total: number;
  available: number;
  booked: number;
  sectionHint: string;
}

export interface Ticket {
  id: string;
  eventId: string;
  tier: TicketTier;
  section: string;
  rowLabel: string;
  seatNumber: number;
  priceUsd: number;
  status: TicketStatus;
  bookingId: string | null;
  bookedByName: string | null;
  bookedByCountry: string | null;
  bookedAt: string | null;
  version: number;
}

export interface CatalogResponse {
  event: ConcertEvent;
  tiers: TierSummary[];
  tickets: Ticket[];
  stats: {
    totalTickets: number;
    availableTickets: number;
    bookedTickets: number;
    totalRevenueUsd: number;
  };
}

export const TIER_ORDER: TicketTier[] = ['VIP', 'FRONT_ROW', 'GA'];

export const TIER_CONFIG: Record<
  TicketTier,
  {
    label: string;
    shortLabel: string;
    priceUsd: number;
    description: string;
    sectionHint: string;
  }
> = {
  VIP: {
    label: 'VIP Box',
    shortLabel: 'VIP',
    priceUsd: 100,
    description: 'Elevated acoustic balcony suites with lounge access and priority doors.',
    sectionHint: 'Balcony Suites A–B · 12 seats',
  },
  FRONT_ROW: {
    label: 'Front Row',
    shortLabel: 'Front Row',
    priceUsd: 50,
    description: 'Reserved orchestral floor seating directly facing the main stage.',
    sectionHint: 'Orchestra Rows A–B · 20 seats',
  },
  GA: {
    label: 'General Admission',
    shortLabel: 'GA',
    priceUsd: 10,
    description: 'Standing access across the open architectural main hall floor.',
    sectionHint: 'Main Hall Floor · 48 passes',
  },
};

export interface GlobalCountryOption {
  code: string;
  name: string;
  region: string;
}

export const GLOBAL_COUNTRIES: GlobalCountryOption[] = [
  { code: 'US', name: 'United States', region: 'North America' },
  { code: 'GB', name: 'United Kingdom', region: 'Europe' },
  { code: 'DE', name: 'Germany', region: 'Europe' },
  { code: 'FR', name: 'France', region: 'Europe' },
  { code: 'CA', name: 'Canada', region: 'North America' },
  { code: 'JP', name: 'Japan', region: 'Asia-Pacific' },
  { code: 'SG', name: 'Singapore', region: 'Asia-Pacific' },
  { code: 'AU', name: 'Australia', region: 'Asia-Pacific' },
  { code: 'KR', name: 'South Korea', region: 'Asia-Pacific' },
  { code: 'IN', name: 'India', region: 'Asia-Pacific' },
  { code: 'BR', name: 'Brazil', region: 'Latin America' },
  { code: 'MX', name: 'Mexico', region: 'Latin America' },
  { code: 'AE', name: 'United Arab Emirates', region: 'Middle East' },
  { code: 'NL', name: 'Netherlands', region: 'Europe' },
  { code: 'SE', name: 'Sweden', region: 'Europe' },
  { code: 'ZA', name: 'South Africa', region: 'Africa' },
];

export function formatUsd(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
