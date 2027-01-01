import { useEffect, useState } from "react";
import { AlertCircle, X } from "lucide-react";
import { type BookingRecord, type Ticket } from "../../shared/types.ts";
import { ApiError, createBooking } from "../lib/api.ts";
import { formatUsd } from "../utils/utils.ts";
import { getUserId } from "../utils/user.ts";

interface CheckoutDrawerProps {
  open: boolean;
  onClose: () => void;
  tickets: Ticket[];
  selectedTicketIds: string[];
  onClearCart: () => void;
  onBookingConfirmed: (booking: BookingRecord) => void;
}

function generateIdempotencyKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `order-${crypto.randomUUID()}`;
  }
  return `order-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function CheckoutBox({
  open,
  onClose,
  tickets,
  selectedTicketIds,
  onClearCart,
  onBookingConfirmed,
}: CheckoutDrawerProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{
    message: string;
    code?: string;
    status?: number;
  } | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(
    generateIdempotencyKey,
  );

  useEffect(() => {
    if (open) {
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const selectedSeatObjects = tickets.filter((t) =>
    selectedTicketIds.includes(t.id),
  );

  const hasItems = selectedSeatObjects.length > 0;

  const subtotalUsd = selectedSeatObjects.reduce(
    (sum, t) => sum + t.priceUsd,
    0,
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!hasItems) {
      setError({
        message: "Add at least one ticket or seat before completing checkout.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        ticketIds: selectedTicketIds,
        idempotencyKey,
        buyerId: getUserId(), // User Id to fetch user bookings if needed
      };

      const result = await createBooking(payload);
      setIdempotencyKey(generateIdempotencyKey());
      onClearCart();
      onBookingConfirmed(result.booking);
      onClose();
    } catch (err) {
      // Do NOT clear cart on failure so the user can retry or switch seats.
      if (err instanceof ApiError) {
        setError({ message: err.message, code: err.code });
      } else {
        setError({ message: "Unable to complete booking. Please try again." });
      }
      // Rotate idempotency key on declined payment or conflict so a fresh corrected attempt executes.
      setIdempotencyKey(generateIdempotencyKey());
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetAndClose = () => {
    setError(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Ticket Checkout"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-zinc-950/35 backdrop-blur-[2px] transition-opacity"
        onClick={handleResetAndClose}
        aria-hidden="true"
      />

      {/* Panel */}
      <div className="relative z-10 w-full max-w-md bg-white h-full shadow-2xl border-l border-zinc-200 flex flex-col">
        <div className="flex items-center justify-between px-6 py-5 border-b border-zinc-200">
          <div>
            <h2 className="text-lg font-semibold text-zinc-900">
              Your Tickets
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              All prices charged in USD
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            aria-label="Close checkout"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6">
          <form
            id="checkout-form"
            onSubmit={handleSubmit}
            className="space-y-6"
          >
            {/* Order Summary */}
            <div>
              <h3 className="text-xs font-medium text-zinc-500 mb-3">
                Selected Seats
              </h3>

              <div className="divide-y divide-zinc-100 border border-zinc-200 rounded-xl px-4">
                {selectedSeatObjects.map((seat) => (
                  <div
                    key={seat.id}
                    className="py-3 flex items-center justify-between text-sm"
                  >
                    <div>
                      <p className="font-mono font-medium text-zinc-900">
                        {seat.id}
                      </p>
                      <p className="text-xs text-zinc-500">{seat.tier}</p>
                    </div>
                    <span className="font-mono font-tabular text-zinc-900">
                      {formatUsd(seat.priceUsd)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-800"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <div>
                  <p className="font-semibold">
                    {error.status === 409
                      ? "Booking Conflict Prevented"
                      : error.status === 402
                        ? "Payment Declined — Rolled Back"
                        : "Checkout Error"}
                  </p>
                  <p className="mt-0.5">{error.message}</p>
                </div>
              </div>
            )}
          </form>
        </div>

        <div className="px-6 py-5 border-t border-zinc-200 bg-zinc-50 space-y-3">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-zinc-600">Total due (USD)</span>
            <span className="text-xl font-semibold font-mono font-tabular text-zinc-900">
              {formatUsd(subtotalUsd)}
            </span>
          </div>
          <button
            type="submit"
            form="checkout-form"
            disabled={!hasItems || submitting}
            className="w-full py-3 px-4 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:bg-zinc-300 disabled:text-zinc-500 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            {submitting
              ? "Reserving seats…"
              : `Confirm Booking · ${formatUsd(subtotalUsd)} USD`}
          </button>
        </div>
      </div>
    </div>
  );
}
