import type { FastifyInstance } from "fastify";
import type { Guard } from "../http.js";

export function healthRoutes(app: FastifyInstance, guard: Guard) {
  app.get("/health", async () => ({ status: "ok", service: "HerPages" }));

  // Separate from /health, so a database outage does not make the platform restart the API.
  app.get("/ready", async () => {
    await guard.services.db.asPublic((q) => q.one("select 1 as ready"));
    return { status: "ready" };
  });
}
