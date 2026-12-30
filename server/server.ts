import express, { type Request, type Response } from "express";
import {z}from "zod";
import { TicketStatus, TicketTier } from "../shared/types";
import { getCatalog } from "./service/db.service";

const PORT = Number(process.env.PORT || 3001);

const TicketTierSchema = z.enum(['VIP', 'FRONT_ROW', 'GA']);
const TicketStatusSchema = z.enum(['available', 'booked']);

async function startServer() {
  const server = express();
  server.use(express.json());

  // Setup revers proxy config
  server.set('trust proxy', true);

  // Top-level payload parsing registered BEFORE all route handlers.
  server.use(express.json({ limit: '64kb' }));

  // Basic security headers.
  server.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  server.get('/api/tickets', async (req: Request, res: Response) => {
    try {
      const rawTier = typeof req.query.tier === 'string' ? req.query.tier : undefined;
      const rawStatus = typeof req.query.status === 'string' ? req.query.status : undefined;

      const parsedTier = rawTier && rawTier !== 'ALL' ? TicketTierSchema.safeParse(rawTier) : null;
      const parsedStatus = rawStatus && rawStatus !== 'ALL' ? TicketStatusSchema.safeParse(rawStatus) : null;

      const catalog = await getCatalog({
        tier: parsedTier?.success ? (parsedTier.data as TicketTier) : undefined,
        status: parsedStatus?.success ? (parsedStatus.data as TicketStatus) : undefined,
      });
      res.json({ tickets: catalog.tickets, tiers: catalog.tiers });
    } catch (error) {
      console.error('GET /api/tickets failed:', error);
      res.status(500).json({ error: 'Unable to load tickets.' });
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
  const app = server.listen(PORT, () => {
    console.log(
      `ShowBooking API server listening on http://localhost:${PORT}`,
    );
  });

  const shutdown = async () => {
    app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error("Failed to start ShowBooking server:", err);
  process.exit(1);
});
