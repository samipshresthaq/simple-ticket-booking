import express, { type Request, type Response } from "express";

const PORT = Number(process.env.PORT || 3001);

async function startServer() {
  const server = express();
  server.use(express.json());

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
