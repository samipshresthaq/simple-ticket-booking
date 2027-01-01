import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  XCircle,
} from "lucide-react";
import {
  type BookingRecord,
  type PaymentSimulation,
} from "../../shared/types.ts";
import { ApiError, cancelBooking, payBooking } from "../lib/api.ts";
import { formatUsd } from "../utils/utils.ts";

interface PaymentModalProps {
  booking: BookingRecord | null;
  onClose: () => void;
  onUpdated: (booking?: BookingRecord) => void;
}

type ModalOutcome =
  "pending" | "confirmed" | "failed" | "expired" | "cancelled";

export function PaymentModal({
  booking,
  onClose,
  onUpdated,
}: PaymentModalProps) {
  // const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyAction, setBusyAction] = useState<
    PaymentSimulation | "cancel" | null
  >(null);
  const [outcome, setOutcome] = useState<ModalOutcome>("pending");
  const [activeBooking, setActiveBooking] = useState<BookingRecord | null>(
    booking,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setActiveBooking(booking);
    setError(null);
    setBusyAction(null);
    if (!booking) {
      setOutcome("pending");
    } else if (booking.status === "confirmed") {
      setOutcome("confirmed");
    } else if (booking.status === "inProgress") {
      setOutcome("pending");
    } else if (booking.status === "cancelled") {
      setOutcome("cancelled");
    } else {
      setOutcome("pending");
    }
  }, [booking]);

  if (!activeBooking) return null;

  const handleSimulatePayment = async (simulatePayment: PaymentSimulation) => {
    setError(null);
    setBusyAction(simulatePayment);
    try {
      const result = await payBooking(activeBooking.id, simulatePayment);
      setActiveBooking(result.booking);
      if (result.expired) {
        setOutcome("expired");
      } else if (result.paid) {
        setOutcome("confirmed");
      } else {
        setOutcome("failed");
      }
      onUpdated(result.booking);
    } catch (err) {
      if (err instanceof ApiError && err.code === "HOLD_EXPIRED") {
        setOutcome("expired");
        setError(
          "Your payment window has expired. The seats have been released.",
        );
        onUpdated();
      } else if (err instanceof ApiError) {
        setError(err.message);
        onUpdated();
      } else {
        setError("Unable to process simulated payment. Please try again.");
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelHold = async () => {
    setError(null);
    setBusyAction("cancel");
    try {
      const result = await cancelBooking(activeBooking.id);
      setActiveBooking(result.booking);
      setOutcome("cancelled");
      onUpdated(result.booking);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to release held seats.",
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Simulated Payment Checkout"
    >
      <div
        className="fixed inset-0 bg-zinc-950/50 backdrop-blur-[2px]"
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md bg-white rounded-2xl shadow-2xl border border-zinc-200 overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between px-6 py-5 border-b border-zinc-200">
          <div>
            <h2 className="mt-1 text-lg font-semibold text-zinc-900">
              Payment
            </h2>
          </div>
        </div>

        <div className="px-6 py-6 space-y-5">
          {/* Status Banner */}
          {outcome === 'confirmed' && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-emerald-900">
                  Booking {activeBooking.id} confirmed
                </p>
                <p className="text-xs text-emerald-800 mt-0.5">
                  Payment simulated successfully. {activeBooking.ticketIds.length} ticket
                  {activeBooking.ticketIds.length === 1 ? ' is' : 's are'} now booked.
                </p>
              </div>
            </div>
          )}

          {outcome === 'failed' && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3">
              <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-red-900">Payment declined</p>
                <p className="text-xs text-red-800 mt-0.5">
                  Your simulated payment failed. Seat(s) {activeBooking.ticketIds.join(', ')} have
                  been released back into available inventory.
                </p>
              </div>
            </div>
          )}

          {outcome === 'expired' && (
            <div className="p-4 rounded-xl bg-zinc-100 border border-zinc-300 flex items-start gap-3">
              <Clock className="w-5 h-5 text-zinc-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-zinc-900">Payment time expired</p>
                <p className="text-xs text-zinc-600 mt-0.5">
                  Payment was not completed in time. Seat(s) {activeBooking.ticketIds.join(', ')}{' '}
                  are now available for other buyers to book.
                </p>
              </div>
            </div>
          )}

          {outcome === 'cancelled' && (
            <div className="p-4 rounded-xl bg-zinc-100 border border-zinc-300 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-zinc-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-zinc-900">Hold released</p>
                <p className="text-xs text-zinc-600 mt-0.5">
                  You cancelled this hold. Seat(s) {activeBooking.ticketIds.join(', ')} are available again.
                </p>
              </div>
            </div>
          )}

          {/* Order Details */}
          <div className="divide-y divide-zinc-100 border border-zinc-200 rounded-xl px-4">
            <div className="py-2.5 flex justify-between text-xs">
              <span className="text-zinc-500">Order Reference</span>
              <span className="font-mono font-medium text-zinc-900">
                {activeBooking.id}
              </span>
            </div>
            <div className="py-2.5 flex justify-between text-xs">
              <span className="text-zinc-500">User ID</span>
              <span className="text-zinc-900">{activeBooking.buyerId}</span>
            </div>
            <div className="py-2.5 flex justify-between text-xs gap-4">
              <span className="text-zinc-500 shrink-0">Seats</span>
              <span className="font-mono text-zinc-900 text-right break-all">
                {activeBooking.ticketIds.join(", ")}
              </span>
            </div>
            <div className="py-2.5 flex justify-between text-sm">
              <span className="text-zinc-600 font-medium">
                Amount Due (USD)
              </span>
              <span className="font-mono font-semibold text-zinc-900 font-tabular">
                {formatUsd(activeBooking.totalUsd)}
              </span>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Actions */}
          {outcome === "pending" ? (
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleSimulatePayment("success")}
                className="w-full py-3 px-4 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:bg-zinc-300 disabled:text-zinc-500 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {busyAction === "success"
                  ? "Confirming payment…"
                  : `Simulate Payment Success · ${formatUsd(activeBooking.totalUsd)} USD`}
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleSimulatePayment("failure")}
                className="w-full py-2.5 px-4 rounded-lg border border-red-300 bg-white text-red-700 text-sm font-medium hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {busyAction === "failure"
                  ? "Releasing seats…"
                  : "Simulate Payment Failure (Release Seats)"}
              </button>
              <div className="pt-1 flex items-center justify-between text-xs text-zinc-500">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => handleCancelHold()}
                  className="underline underline-offset-4 hover:text-zinc-900 cursor-pointer disabled:opacity-50"
                >
                  Cancel Booking
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={onClose}
              className="w-full py-3 px-4 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 disabled:bg-zinc-300 disabled:text-zinc-500 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
