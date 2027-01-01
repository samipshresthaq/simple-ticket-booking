import express, { type Request, type Response } from "express";
import { z } from "zod";
import {
  cancelBooking,
  createBooking,
  getBookings,
  getTickets,
  payBooking,
  resetBookings,
} from "./service/db.service";
import { StoreError } from "./store/utils";

const PORT = Number(process.env.PORT || 3001);

const CreateBookingSchema = z
  .object({
    ticketIds: z
      .array(
        z
          .string()
          .trim()
          .regex(/^[A-Z0-9-]+$/, "Invalid ticket ID format")
          .max(24),
      )
      .max(20), // max 20 tickets only to prevent hoarders
    buyerId: z.string().default("random-buyer"),
    idempotencyKey: z.string().trim().min(4).max(120).optional(),
  })
  .refine(
    (val) =>
      (Array.isArray(val.ticketIds) && val.ticketIds.length > 0) || {
        message: "Provide specific ticketIds to book.",
      },
  );

const PayBookingSchema = z.object({
  simulatePayment: z.enum(["success", "failure"]).default("success"),
});

const BookingIdParamSchema = z
  .string()
  .trim()
  .regex(/^BK-[A-F0-9]{8}$/);

const ResetSchema = z.object({
  confirm: z.literal(true),
});

async function startServer() {
  const server = express();
  server.use(express.json());

  // Setup revers proxy config
  server.set("trust proxy", true);

  // Top-level payload parsing registered BEFORE all route handlers.
  server.use(express.json({ limit: "64kb" }));

  // Basic security headers.
  server.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  // Simple SSE subscribers so open browser tabs receive live availability updates.
  const sseClients = new Set<Response>();
  function broadcastInventoryChange(reason: string) {
    const payload = JSON.stringify({
      type: "inventory_updated",
      reason,
      timestamp: new Date().toISOString(),
    });
    for (const client of sseClients) {
      try {
        client.write(`data: ${payload}\n\n`);
      } catch {
        sseClients.delete(client);
      }
    }
  }

  server.get("/api/stream", (req: Request, res: Response) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: "connected" })}\n\n`);
    sseClients.add(res);

    const keepAlive = setInterval(() => {
      try {
        res.write(": keepalive\n\n");
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on("close", () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  // Get tickets
  server.get("/api/tickets", async (_req: Request, res: Response) => {
    try {
      const catalog = await getTickets();
      res.json({ tickets: catalog.tickets });
    } catch (error) {
      console.error("GET /api/tickets failed:", error);
      res.status(500).json({ error: "Unable to load tickets." });
    }
  });

  server.get("/api/bookings", async (req: Request, res: Response) => {
    try {
      const rawLimit = Number(req.query.limit ?? 50);
      const limit = Number.isFinite(rawLimit)
        ? Math.min(Math.max(1, rawLimit), 200)
        : 50;
      const bookings = await getBookings(limit);
      res.json({ bookings });
    } catch (error) {
      console.error("GET /api/bookings failed:", error);
      res.status(500).json({ error: "Unable to load bookings." });
    }
  });

  server.post("/api/bookings", async (req: Request, res: Response) => {
    const rawBody = req.body && typeof req.body === "object" ? req.body : {};
    const headerKey =
      typeof req.headers["idempotency-key"] === "string"
        ? req.headers["idempotency-key"]
        : undefined;

    const parsed = CreateBookingSchema.safeParse({
      ...rawBody,
      idempotencyKey: headerKey,
    });

    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message || "Invalid booking request payload.",
        code: "VALIDATION_ERROR",
      });
      return;
    }

    try {
      const result = await createBooking(parsed.data);
      broadcastInventoryChange("booking_confirmed");
      res.status(result.replayed ? 200 : 201).json(result);
    } catch (error) {
      if (error instanceof StoreError) {
        res.status(error.statusCode).json({
          error: error.message,
          code: error.code,
          conflictingTicketIds: error.conflictingTicketIds,
        });
        return;
      }
      console.error("POST /api/bookings failed:", error);
      res
        .status(500)
        .json({ error: "Unexpected booking error. Please try again." });
    }
  });

  server.post(
    "/api/bookings/:bookingId/pay",
    async (req: Request, res: Response) => {
      const parsedId = BookingIdParamSchema.safeParse(req.params.bookingId);
      if (!parsedId.success) {
        res
          .status(400)
          .json({
            error: "Invalid booking reference ID.",
            code: "VALIDATION_ERROR",
          });
        return;
      }

      const rawBody = req.body && typeof req.body === "object" ? req.body : {};
      const parsedBody = PayBookingSchema.safeParse(rawBody);
      if (!parsedBody.success) {
        res.status(400).json({
          error: 'Provide simulatePayment as "success" or "failure".',
          code: "VALIDATION_ERROR",
        });
        return;
      }

      try {
        const result = await payBooking(
          parsedId.data,
          parsedBody.data.simulatePayment,
        );
        broadcastInventoryChange(
          result.expired
            ? "booking_expired"
            : result.paid
              ? "booking_pyament_success"
              : "booking_payment_failed",
        );

        if (result.expired) {
          res.status(410).json({
            ...result,
            error:
              "This payment window has expired and its seats were released to other buyers.",
            code: "HOLD_EXPIRED",
          });
          return;
        }

        res.json(result);
      } catch (error) {
        if (error instanceof StoreError) {
          res.status(error.statusCode).json({
            error: error.message,
            code: error.code,
            conflictingTicketIds: error.conflictingTicketIds,
          });
          return;
        }
        console.error("POST /api/bookings/:bookingId/pay failed:", error);
        res
          .status(500)
          .json({ error: "Unable to process payment simulation." });
      }
    },
  );

  server.post(
    "/api/bookings/:bookingId/cancel",
    async (req: Request, res: Response) => {
      const parsedId = BookingIdParamSchema.safeParse(req.params.bookingId);
      if (!parsedId.success) {
        res
          .status(400)
          .json({
            error: "Invalid booking reference ID.",
            code: "VALIDATION_ERROR",
          });
        return;
      }

      try {
        const result = await cancelBooking(parsedId.data);
        broadcastInventoryChange("booking_cancelled");
        res.json(result);
      } catch (error) {
        if (error instanceof StoreError) {
          res
            .status(error.statusCode)
            .json({ error: error.message, code: error.code });
          return;
        }
        console.error("POST /api/bookings/:bookingId/cancel failed:", error);
        res.status(500).json({ error: "Unable to cancel booking." });
      }
    },
  );

  server.post("/api/reset-bookings", async (req: Request, res: Response) => {
    const rawBody = req.body && typeof req.body === "object" ? req.body : {};
    const parsed = ResetSchema.safeParse(rawBody);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: "Confirmation flag { confirm: true } is required." });
      return;
    }

    try {
      await resetBookings();
      broadcastInventoryChange("inventory_reset");
      res.json({
        ok: true,
        service: "show-booking-api",
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      console.error("POST /api/reset failed:", error);
      res.status(500).json({ error: "Unable to reset inventory." });
    }
  });

  // health api
  server.get("/api/health", (_req: Request, res: Response) => {
    res.status(200).json({
      ok: true,
      service: "show-booking-api",
      timestamp: new Date().toISOString(),
    });
  });

  // Unknown API route handler
  server.all("/api/*path", (_req: Request, res: Response) => {
    res.status(404).json({ error: "API route not found." });
  });

  // start server
  const app = server.listen(PORT, "0.0.0.0", () => {
    console.log(`ShowBooking API server listening on http://localhost:${PORT}`);
  });

  const shutdown = async () => {
    app.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

startServer().catch((err) => {
  console.error("Failed to start ShowBooking server:", err);
  process.exit(1);
});
