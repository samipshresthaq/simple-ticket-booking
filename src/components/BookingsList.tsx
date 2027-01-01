import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { type BookingRecord } from "../../shared/types.ts";
import { formatUsd } from "../utils/utils.ts";

interface BookingsViewProps {
  bookings: BookingRecord[];
  onResetInventory: () => Promise<void>;
}

export function BookingsList({
  bookings,
  onResetInventory,
}: BookingsViewProps) {
  const [resetting, setResetting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleReset = async () => {
    setActionError(null);
    setResetting(true);
    try {
      await onResetInventory();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to reset inventory.",
      );
    } finally {
      setResetting(false);
    }
  };

  return (
    <section
      id="bookings"
      className="scroll-mt-20 py-16 border-t border-zinc-200"
    >
      <div className="max-w-6xl mx-auto px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="mt-1 text-3xl font-semibold tracking-tight text-zinc-900">
              Booking List
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleReset}
              disabled={resetting}
              className="px-3.5 py-2 text-xs font-medium bg-white border border-zinc-300 text-zinc-800 rounded-lg hover:bg-zinc-50 inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              {resetting ? "Resetting…" : "Reset Bookings"}
            </button>
          </div>
        </div>

        {actionError && (
          <div
            role="alert"
            className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
          >
            {actionError}
          </div>
        )}

        <div className="mt-8 bg-white border border-zinc-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                  <th className="py-3 px-4">Order ID</th>
                  <th className="py-3 px-4">Buyer ID</th>
                  <th className="py-3 px-4">Seats</th>
                  <th className="py-3 px-4 text-right">Total (USD)</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-sm">
                {bookings.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-12 text-center text-sm text-zinc-500"
                    >
                      No bookings yet. Reserve a seat above or run the
                      concurrency test below.
                    </td>
                  </tr>
                ) : (
                  bookings.map((booking) => (
                    <tr
                      key={booking.id}
                      className="hover:bg-zinc-50 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-medium text-zinc-900 whitespace-nowrap">
                        {booking.id}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-sm text-zinc-900">
                          {booking.buyerId}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-zinc-700 max-w-[240px] truncate">
                        {booking.ticketIds.join(", ")}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-tabular text-zinc-900 whitespace-nowrap">
                        {formatUsd(booking.totalUsd)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            booking.status === "confirmed"
                              ? "text-emerald-700"
                              : "text-zinc-500"
                          }`}
                        >
                          {booking.status === "confirmed"
                            ? "Confirmed"
                            : booking.status === "inProgress"
                              ? "Payment Pending"
                              : "Cancelled"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
