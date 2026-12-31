import { useMemo } from "react";
import { Check, RotateCcw } from "lucide-react";
import { type Ticket } from "../../shared/types.ts";
import { formatUsd } from "../utils/utils.ts";

interface SeatMapSectionProps {
  tickets: Ticket[];
  selectedTicketIds: string[];
  resetting: boolean;
  actionError: string | null;
  onToggleSeat: (ticketId: string) => void;
  onClearSelection: () => void;
  onOpenCheckout: () => void;
  handleReset: () => void;
}

export function SeatMapSection({
  tickets,
  selectedTicketIds,
  resetting,
  actionError,
  onToggleSeat,
  onClearSelection,
  onOpenCheckout,
  handleReset,
}: SeatMapSectionProps) {
  const selectedSet = useMemo(
    () => new Set(selectedTicketIds),
    [selectedTicketIds],
  );

  const vipTickets = useMemo(
    () => tickets.filter((t) => t.tier === "VIP"),
    [tickets],
  );
  const frontRowTickets = useMemo(
    () => tickets.filter((t) => t.tier === "FRONT_ROW"),
    [tickets],
  );
  const gaTickets = useMemo(
    () => tickets.filter((t) => t.tier === "GA"),
    [tickets],
  );

  const selectedSubtotal = useMemo(() => {
    return tickets
      .filter((t) => selectedSet.has(t.id))
      .reduce((sum, t) => sum + t.priceUsd, 0);
  }, [tickets, selectedSet]);

  const renderSeatButton = (ticket: Ticket) => {
    const isBooked = ticket.status === "booked";
    const isSelected = selectedSet.has(ticket.id);
    const shortLabel =
      ticket.tier === "GA"
        ? String(ticket.seatNumber).padStart(2, "0")
        : `${ticket.id.split("-")[1][0]}${ticket.seatNumber}`;

    return (
      <button
        key={ticket.id}
        type="button"
        disabled={isBooked}
        onClick={() => onToggleSeat(ticket.id)}
        title={
          isBooked
            ? `${ticket.id} · Booked`
            : `${ticket.id} · ${ticket.tier} · ${formatUsd(ticket.priceUsd)} USD`
        }
        aria-label={
          isBooked
            ? `${ticket.id} unavailable`
            : `${ticket.id} ${ticket.tier} ${formatUsd(ticket.priceUsd)} ${isSelected ? "selected" : "available"}`
        }
        className={`relative h-10 min-w-[44px] px-2 rounded-md border font-mono text-xs font-medium font-tabular transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-1 ${
          isBooked
            ? "bg-zinc-100 border-zinc-200 text-zinc-400 cursor-not-allowed line-through"
            : isSelected
              ? "bg-zinc-900 border-zinc-900 text-white shadow-sm"
              : "bg-white border-zinc-300 text-zinc-900 hover:border-zinc-900 hover:bg-zinc-50 cursor-pointer"
        }`}
      >
        <span className="flex items-center justify-center gap-1 whitespace-nowrap">
          {isSelected && (
            <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
          )}
          {shortLabel}
        </span>
      </button>
    );
  };

  return (
    <section
      id="seat-map"
      className="scroll-mt-20 py-16 border-t border-zinc-200"
    >
      <div className="max-w-6xl mx-auto px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <h2 className="mt-1 text-3xl font-semibold tracking-tight text-zinc-900">
              All Available Tickets &amp; Seat Map
            </h2>
          </div>
        </div>
        {/* Selection summary strip */}

        <div className="sticky top-0 z-50 mt-6 flex flex-wrap items-center justify-between gap-4 bg-white border border-zinc-300 rounded-xl px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-700">
            <span className="font-semibold text-zinc-900 font-tabular">
              {selectedTicketIds.length} seat
              {selectedTicketIds.length === 1 ? "" : "s"} selected
            </span>
            <span aria-hidden="true" className="text-zinc-300">
              ·
            </span>
            <span className="font-mono text-xs text-zinc-600 max-w-md">
              {selectedTicketIds.join(", ")}
            </span>
            <span aria-hidden="true" className="text-zinc-300">
              ·
            </span>
            <span className="font-mono font-medium text-zinc-900 font-tabular">
              {formatUsd(selectedSubtotal)} USD
            </span>
          </div>
          <div className="flex items-center gap-3">
            {selectedSet.size > 0 && (
              <>
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="text-xs font-medium text-zinc-600 hover:text-zinc-900 underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={onOpenCheckout}
                  className="px-4 py-2 text-xs font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Buy
                </button>
              </>
            )}
          </div>
        </div>

        <div className="mt-1 border-zinc-200 rounded-2xl pt-2">
          <button
            type="button"
            onClick={handleReset}
            disabled={resetting}
            className="px-3.5 py-2 text-xs font-medium bg-white border border-zinc-300 text-zinc-800 rounded-lg hover:bg-zinc-50 inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            {resetting ? "Resetting…" : "Reset All Seats"}
          </button>
          {actionError && (
            <div
              role="alert"
              className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
            >
              {actionError}
            </div>
          )}
        </div>

        <div className="mt-8 bg-white border border-zinc-200 rounded-2xl p-6 md:p-8">
          {/* Stage visual orientation */}
          <div className="max-w-xl mx-auto mb-10 text-center">
            <div className="h-11 rounded-b-3xl bg-zinc-900 text-zinc-100 flex items-center justify-center text-xs font-medium tracking-widest uppercase">
              Main Stage
            </div>
            <p className="mt-2 text-xs text-zinc-500">
              All seats face the stage · Click any available seat to add it to
              your order
            </p>
          </div>

          {/* Key / Legend */}
          <div className="flex flex-wrap items-center justify-center gap-6 mb-10 text-xs text-zinc-600">
            <div className="flex items-center gap-2">
              <span
                className="inline-block w-4 h-4 rounded border border-zinc-300 bg-white"
                aria-hidden="true"
              />
              <span>Available</span>
            </div>
            <div className="flex items-center gap-2">
              <span
                className="inline-block w-4 h-4 rounded border border-zinc-900 bg-zinc-900"
                aria-hidden="true"
              />
              <span>Selected</span>
            </div>
            <div className="flex items-center gap-2">
              <span
                className="inline-block w-4 h-4 rounded border border-zinc-200 bg-zinc-100"
                aria-hidden="true"
              />
              <span>Booked</span>
            </div>
          </div>

          <div className="space-y-10">
            {/* Front Row Orchestra */}
            <div className="border-t border-zinc-100 pt-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
                <div className="flex items-baseline gap-3">
                  <h3 className="text-base font-semibold text-zinc-900">
                    Front Row Orchestra
                  </h3>
                  <span className="text-xs font-mono text-zinc-500 font-tabular">
                    $50 USD
                  </span>
                </div>
                <span className="text-xs text-zinc-500 font-tabular">
                  {
                    frontRowTickets.filter((t) => t.status === "available")
                      .length
                  }{" "}
                  of {frontRowTickets.length} available
                </span>
              </div>
              <div className="space-y-2.5 overflow-x-auto pb-1">
                {["Row A", "Row B"].map((rowLabel) => (
                  <div
                    key={rowLabel}
                    className="flex items-center gap-3 min-w-max"
                  >
                    <span className="w-12 text-xs font-medium text-zinc-500 shrink-0">
                      {rowLabel}
                    </span>
                    <div className="flex items-center gap-2">
                      {frontRowTickets
                        .filter((t) =>
                          t.id.split("-")[1].startsWith(rowLabel.split(" ")[1]),
                        )
                        .map(renderSeatButton)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* VIP Balcony */}
            <div className="border-t border-zinc-100 pt-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
                <div className="flex items-baseline gap-3">
                  <h3 className="text-base font-semibold text-zinc-900">
                    VIP Box Suites
                  </h3>
                  <span className="text-xs font-mono text-zinc-500 font-tabular">
                    $100 USD
                  </span>
                </div>
                <span className="text-xs text-zinc-500 font-tabular">
                  {vipTickets.filter((t) => t.status === "available").length} of{" "}
                  {vipTickets.length} available
                </span>
              </div>
              <div className="space-y-2.5 overflow-x-auto pb-1">
                {["Box A", "Box B"].map((rowLabel) => (
                  <div
                    key={rowLabel}
                    className="flex items-center gap-3 min-w-max"
                  >
                    <span className="w-12 text-xs font-medium text-zinc-500 shrink-0">
                      {rowLabel}
                    </span>
                    <div className="flex items-center gap-2">
                      {vipTickets
                        .filter((t) =>
                          t.id.split("-")[1].startsWith(rowLabel.split(" ")[1]),
                        )
                        .map(renderSeatButton)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* General Admission Floor */}
            <div className="border-t border-zinc-100 pt-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
                <div className="flex items-baseline gap-3">
                  <h3 className="text-base font-semibold text-zinc-900">
                    General Admission Floor
                  </h3>
                  <span className="text-xs font-mono text-zinc-500 font-tabular">
                    $10 USD
                  </span>
                </div>
                <span className="text-xs text-zinc-500 font-tabular">
                  {gaTickets.filter((t) => t.status === "available").length} of{" "}
                  {gaTickets.length} available
                </span>
              </div>
              <div className="grid grid-cols-6 sm:grid-cols-8 md:grid-cols-12 gap-2">
                {gaTickets.map(renderSeatButton)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
