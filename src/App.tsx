import { useCallback, useEffect, useState } from "react";
import { SeatMapSection } from "./components/SeatMapView";
import type { BookingRecord, TicketResponse } from "../shared/types";
import { fetchBookings, fetchTicket, resetBookings } from "./lib/api";

import { CheckoutBox } from "./components/CheckoutBox.tsx";
import { BookingsList } from "./components/BookingsList.tsx";
import { PaymentModal } from "./components/PaymentModal.tsx";

function App() {
  const [catalog, setCatalog] = useState<TicketResponse | null>(null);
  const [selectedTicketIds, setSelectedTicketIds] = useState<string[]>([]);
  const [activePaymentBooking, setActivePaymentBooking] =
    useState<BookingRecord | null>(null);

  const [bookings, setBookings] = useState<BookingRecord[]>([]);

  const [actionError, setActionError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const [checkoutOpen, setCheckoutOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const handleClearCart = () => {
    setSelectedTicketIds([]);
  };

  const loadData = useCallback(async () => {
    try {
      const [catData, bookingData] = await Promise.all([
        fetchTicket(),
        fetchBookings(50),
      ]);
      setCatalog(catData);
      setBookings(bookingData.bookings);
      setLoadError(null);
      // Drop any locally selected seats that were booked by someone else in the meantime.
      setSelectedTicketIds((prev) => {
        if (prev.length === 0) return prev;
        const availableSet = new Set(
          catData.tickets
            .filter((t) => t.status === "available")
            .map((t) => t.id),
        );
        return prev.filter((id) => availableSet.has(id));
      });
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : "Unable to load concert inventory.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const handleToggleSeat = (ticketId: string) => {
    setSelectedTicketIds((prev) =>
      prev.includes(ticketId)
        ? prev.filter((id) => id !== ticketId)
        : [...prev, ticketId],
    );
  };

  const handleBookingConfirmed = (booking: BookingRecord) => {
    setActivePaymentBooking(booking);
    loadData();
  };

  const handlePaymentUpdated = () => {
    loadData();
  };

  const handleReset = async () => {
    setActionError(null);
    setResetting(true);
    try {
      await resetBookings();
      handleClearCart();
      await loadData();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to reset inventory.",
      );
    } finally {
      setResetting(false);
    }
  };

  // Subscribe to SSE updates so multiple global tabs stay synchronized.
  useEffect(() => {
    const source = new EventSource("/api/stream");
    source.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as { type?: string };
        if (msg.type === "inventory_updated") {
          loadData();
        }
      } catch {
        // Ignore malformed keepalive frames.
      }
    };
    return () => source.close();
  }, [loadData]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <>
      {loading && (
        <div className="max-w-6xl mx-auto px-6 pb-8">
          <div
            role="alert"
            className="p-4 mt-8 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between gap-4 text-sm text-blue-800"
          >
            <span>Loading...</span>
          </div>
        </div>
      )}
      {loadError && (
        <div className="max-w-6xl mx-auto px-6 pb-8">
          <div
            role="alert"
            className="p-4 mt-8 rounded-xl bg-red-50 border border-red-200 flex items-center justify-between gap-4 text-sm text-red-800"
          >
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void loadData()}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-red-200 rounded-md hover:bg-red-100 cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {catalog && (
        <SeatMapSection
          tickets={catalog.tickets}
          selectedTicketIds={selectedTicketIds}
          resetting={resetting}
          actionError={actionError}
          onToggleSeat={handleToggleSeat}
          onClearSelection={() => setSelectedTicketIds([])}
          onOpenCheckout={() => setCheckoutOpen(true)}
        />
      )}

      <BookingsList bookings={bookings} onResetInventory={handleReset} />

      <CheckoutBox
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        tickets={catalog?.tickets ?? []}
        selectedTicketIds={selectedTicketIds}
        onClearCart={handleClearCart}
        onBookingConfirmed={handleBookingConfirmed}
      />

      <PaymentModal
        booking={activePaymentBooking}
        onClose={() => setActivePaymentBooking(null)}
        onUpdated={handlePaymentUpdated}
      />
    </>
  );
}

export default App;
