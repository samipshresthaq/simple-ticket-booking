import { optionalFilters } from "@prisma/orm-family-sql/orm-client";
import { db } from "../../prisma/db";
import { CatalogResponse, TicketStatus, TicketTier, TierSummary } from "../../shared/types";
import { mapTicket } from "../store/pgStore";
import { DEFAULT_EVENT } from "../../prisma/utils";

export const TIER_ORDER: TicketTier[] = ["VIP", "FRONT_ROW", "GA"];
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

interface TicketFilter {
  tier?: TicketTier;
  status?: TicketStatus;
}

export const getCatalog = async (
  filter: TicketFilter,
): Promise<CatalogResponse> => {
  if (!db) {
    throw new Error("DB connection failed");
  }

  const filters: TicketFilter = {};

  if (filter.tier) {
    filters.tier = filter.tier;
  }

  const rows = await db.orm.public.Ticket.orderBy((u) => u.id.desc())
    .with(optionalFilters({ tier: filter.tier, status: filter.status }))
    .all();
  const allTickets = rows.map(mapTicket);

  const tierMap = new Map<
    TicketTier,
    { total: number; available: number; booked: number }
  >();
  for (const tier of TIER_ORDER) {
    tierMap.set(tier, { total: 0, available: 0, booked: 0 });
  }

  let bookedTickets = 0;
  let totalRevenueUsd = 0;

  for (const ticket of allTickets) {
    const bucket = tierMap.get(ticket.tier)!;
    bucket.total += 1;
    if (ticket.status === "booked") {
      bucket.booked += 1;
      bookedTickets += 1;
      totalRevenueUsd += ticket.priceUsd;
    } else {
      bucket.available += 1;
    }
  }

  const tiers: TierSummary[] = TIER_ORDER.map((tier) => {
    const cfg = TIER_CONFIG[tier];
    const bucket = tierMap.get(tier)!;
    return {
      tier,
      label: cfg.label,
      shortLabel: cfg.shortLabel,
      description: cfg.description,
      priceUsd: cfg.priceUsd,
      total: bucket.total,
      available: bucket.available,
      booked: bucket.booked,
      sectionHint: cfg.sectionHint,
    };
  });

  return {
    event: DEFAULT_EVENT,
    tiers,
    tickets: allTickets,
    stats: {
      totalTickets: allTickets.length,
      availableTickets: allTickets.length - bookedTickets,
      bookedTickets,
      totalRevenueUsd,
    },
  };
};
