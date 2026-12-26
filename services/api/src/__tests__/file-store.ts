import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { ObjectStore } from "../object-store.js";

/** A small private file server with links that work once for one file, like real storage. */
export async function startFileStore(port = 0) {
  const files = new Map<string, Buffer>();
  const links = new Map<string, { method: string; key: string; length?: number }>();
  const seen: string[] = [];
  const server = createServer(async (request, response) => {
    seen.push(`${request.method} ${request.headers.authorization ?? ""}`);
    const link = links.get(request.url ?? "");
    if (!link || link.method !== request.method) return void response.writeHead(403).end();
    if (request.method === "GET") {
      const file = files.get(link.key);
      return void (file ? response.end(file) : response.writeHead(404).end());
    }
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks);
    if (body.length !== link.length) return void response.writeHead(403).end();
    files.set(link.key, body);
    response.end();
  });
  await new Promise<void>((ready) => server.listen(port, "127.0.0.1", ready));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const link = (entry: { method: string; key: string; length?: number }) => {
    const path = `/${randomBytes(16).toString("hex")}`;
    links.set(path, entry);
    return `${base}${path}`;
  };
  const store: ObjectStore = {
    uploadUrl: async (key, length) => link({ method: "PUT", key, length }),
    downloadUrl: async (key) => link({ method: "GET", key }),
    async inspect(key) {
      const file = files.get(key);
      return file ? { sha256: createHash("sha256").update(file).digest("hex"), byteLength: file.length } : null;
    },
    async remove(key) {
      files.delete(key);
    },
  };
  return { store, files, seen, stop: () => new Promise((done) => server.close(done)) };
}
