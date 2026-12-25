import { createServer, type AddressInfo } from "node:net";
import { expect, it } from "vitest";
import { startLocalPostgres } from "../testing/local-postgres.js";

const listen = () => new Promise<{ port: number; close: () => void }>((resolve) => {
  const server = createServer().listen(0, "127.0.0.1", () => resolve({ port: (server.address() as AddressInfo).port, close: () => server.close() }));
});

it("starts on another port when the first was taken in the meantime", async () => {
  const taken = await listen();
  const spare = await listen();
  spare.close();
  const ports = [taken.port, spare.port];
  const db = await startLocalPostgres({ empty: true, pickPort: async () => ports.shift()! });
  try {
    expect((await db.admin.query("show port")).rows).toEqual([{ port: String(spare.port) }]);
  } finally {
    await db.stop();
    taken.close();
  }
});

it("says why when PostgreSQL cannot start for another reason", async () => {
  await expect(startLocalPostgres({ empty: true, pickPort: async () => 99_999 })).rejects.toThrow(/99999.*outside the valid range/s);
});
