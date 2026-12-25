import { createHash } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { hashStream, s3Store, type ObjectStore } from "../object-store.js";

let answer: { status: number; body: string };
let seen: IncomingMessage[];
let store: ObjectStore;
const server = createServer((request, response) => {
  seen.push(request);
  response.writeHead(answer.status).end(answer.body);
});
const SECRET = "synthetic-secret-key";

beforeAll(async () => {
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const { port } = server.address() as AddressInfo;
  store = s3Store({ endpoint: `http://127.0.0.1:${port}/storage/v1/s3/`, bucket: "backups", region: "ap-south-1", accessKeyId: "synthetic-id", secretAccessKey: SECRET });
});
beforeEach(() => {
  seen = [];
  answer = { status: 200, body: "" };
});
afterAll(() => void server.close());

it("makes links for one file, one action and ten minutes, and binds the size of an upload", async () => {
  const upload = new URL(await store.uploadUrl("some-key", 1234));
  expect(upload.pathname).toBe("/storage/v1/s3/backups/some-key");
  expect(upload.searchParams.get("X-Amz-Expires")).toBe("600");
  expect(upload.searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;host");
  expect(upload.searchParams.get("X-Amz-Credential")).toMatch(/^synthetic-id\/\d{8}\/ap-south-1\/s3\/aws4_request$/);
  const signature = (url: string) => new URL(url).searchParams.get("X-Amz-Signature");
  expect(signature(await store.uploadUrl("some-key", 1235))).not.toBe(signature(upload.toString()));
  expect(signature(await store.downloadUrl("some-key"))).not.toBe(signature(upload.toString()));
  expect(upload.toString()).not.toContain(SECRET);
  // Making a link asks storage nothing.
  expect(seen).toHaveLength(0);
});

it("hashes what storage really holds and stops reading something too large", async () => {
  answer.body = "ciphertext";
  expect(await store.inspect("k", 100)).toEqual({ sha256: createHash("sha256").update("ciphertext").digest("hex"), byteLength: 10 });
  expect(seen[0]!.headers.authorization).toMatch(/^AWS4-HMAC-SHA256 /);
  let pulled = 0;
  const endless = new ReadableStream<Uint8Array>({ pull: (c) => void (pulled++, c.enqueue(new Uint8Array(1000))) });
  expect(await hashStream(endless, 5000)).toMatchObject({ sha256: "" });
  expect(pulled).toBeLessThan(10);
});

it("treats a missing file as missing and any other refusal as a failure", async () => {
  answer.status = 404;
  expect(await store.inspect("k", 100)).toBeNull();
  await store.remove("k");
  expect(seen.at(-1)!.method).toBe("DELETE");
  answer.status = 403;
  await expect(store.inspect("k", 100)).rejects.toThrow("403");
  await expect(store.remove("k")).rejects.toThrow("403");
});
