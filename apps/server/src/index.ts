// Bun server — hosts the Mastra agent team and stats tools.
// OTLP-first ingestion endpoint + agent API (hono on Bun).
import { Hono } from "hono";

const app = new Hono();

app.get("/health", (c) => c.json({ ok: true }));

export default {
  port: Number(process.env.PORT ?? 4000),
  fetch: app.fetch,
};
