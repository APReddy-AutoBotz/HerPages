import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startWorld, type World } from "./world.js";

const api = JSON.parse(readFileSync(new URL("../../../../docs/03-architecture/openapi.json", import.meta.url), "utf8"));
type Schema = Record<string, any>;
const resolve = (schema: Schema): Schema => {
  if (!schema.$ref) return schema;
  const [file, pointer = ""] = schema.$ref.split("#");
  const root = file ? JSON.parse(readFileSync(new URL(`../../../../contracts/${file.split("/").at(-1)}`, import.meta.url), "utf8")) : api;
  return resolve(pointer.split("/").filter(Boolean).reduce((at: Schema, key: string) => at[key.replaceAll("~1", "/").replaceAll("~0", "~")]!, root));
};

/** Something the published contract allows. */
function fitting(given: Schema): unknown {
  const s = resolve(given);
  if (s.const !== undefined) return s.const;
  if (s.enum) return s.enum[0];
  if (s.oneOf || s.anyOf) return fitting((s.oneOf ?? s.anyOf)[0]);
  if (s.allOf) return Object.assign({}, ...s.allOf.map(fitting));
  const type = Array.isArray(s.type) ? s.type[0] : s.type;
  if (type === "object" || s.properties) return Object.fromEntries(Object.entries<Schema>(s.properties ?? {}).map(([name, value]) => [name, fitting(value)]));
  if (type === "array") return Array.from({ length: Math.max(1, s.minItems ?? 1) }, () => fitting(s.items ?? {}));
  if (type === "integer" || type === "number") return s.minimum ?? 1;
  if (type === "boolean") return true;
  if (s.format === "uuid") return randomUUID();
  if (s.format === "date-time") return new Date().toISOString();
  if (s.format === "uri") return "https://example.com/made-up";
  if (s.pattern?.includes("a-f0-9")) return "a".repeat(64);
  return "Made-up words".padEnd(s.minLength ?? 1, "x").slice(0, s.maxLength ?? 200);
}

const HOSTILE: unknown[] = [
  null, "", "\u0000", "before\u0000after", "\ud800", "'; drop schema hp cascade; --", "x".repeat(20_000), "%00", "../../etc/passwd",
  -1, 0, 2 ** 31, 2 ** 53, 1e308, true, [], {}, [[]], ["\u0000"], { $ne: null }, "9999-12-31T23:59:59Z", "0000-01-01T00:00:00Z", "infinity", "https://example.com/\u0000", "https://user@example.com",
];

/** Every way of putting one hostile value in place of one part of the body. */
function* damaged(body: unknown, put: (value: unknown) => unknown = (value) => value): Generator<unknown> {
  for (const value of HOSTILE) yield put(value);
  if (Array.isArray(body)) { if (body.length > 0) yield* damaged(body[0], (value) => put([value, ...body.slice(1)])); return; }
  if (body && typeof body === "object") {
    for (const [name, inner] of Object.entries(body)) yield* damaged(inner, (value) => put({ ...body, [name]: value }));
  }
}

let w: World;
beforeAll(async () => { w = await startWorld(); });
afterAll(() => w?.stop());

describe("damaged requests", () => {
  it("are refused by every address without the service failing", { timeout: 180_000 }, async () => {
    const people = await Promise.all(Array.from({ length: 5 }, () => w.visitor()));
    const failed = new Set<string>();
    let sent = 0;
    const send = async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
      // The limits per person are not what this is about.
      if (++sent % 40 === 0) await w.db.admin.query("truncate hp.rate_counters");
      const { token } = people[sent % people.length]!;
      const answer = await w.app.inject({
        method: method as "GET", url,
        headers: { authorization: `Bearer ${token}`, "idempotency-key": randomUUID(), ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
        ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
      });
      return answer.statusCode;
    };
    for (const [path, methods] of Object.entries<Record<string, Schema>>(api.paths)) {
      for (const [name, operation] of Object.entries(methods)) {
        if (name === "parameters" || path === "/v1/privacy/deletions" || path.includes("sign-out")) continue;
        const method = name.toUpperCase();
        if (!w.app.hasRoute({ method: method as "GET", url: path.replace(/\{(\w+)\}/g, ":$1") })) continue;
        const url = path.replace(/\{\w+\}/g, () => randomUUID());
        // Only what the service did not expect is written to its log. "Not available right now" is an answer.
        const note = (_status: number, what: unknown) => {
          const trouble = w.logs.splice(0).filter((line) => line.includes('"level":50'));
          if (trouble.length > 0) failed.add(`${method} ${path} ${JSON.stringify(what).slice(0, 120)}: ${trouble[0]}`);
        };
        for (const value of ["%00", "%ED%A0%80", "a%00b", "'", "-1", "1e9", "%", "[]", "x".repeat(3000)]) {
          if (path.includes("{")) note(await send(method, path.replace(/\{\w+\}/g, value), method === "GET" ? undefined : {}), value);
          if (method === "GET") for (const query of ["cursor", "limit", "before", "state", "purpose", "status"]) note(await send(method, `${url}?${query}=${value}`), `${query}=${value}`);
        }
        const schema = operation.requestBody?.content?.["application/json"]?.schema;
        if (!schema) continue;
        const whole = fitting(schema);
        note(await send(method, url, whole), "fitting");
        for (const body of damaged(whole)) note(await send(method, url, body), body);
      }
    }
    expect([...failed]).toEqual([]);
    expect(sent).toBeGreaterThan(5000);
  });

  it("do not get a second meaning from a cursor somebody wrote themselves", async () => {
    for (const inside of ['["infinity","x"]', "[1,2]", '{"a":1}', "null", '["2026-01-01","' + randomUUID() + '","more"]', "[]", '[["a"],["b"]]', '["\\u0000","' + randomUUID() + '"]']) {
      const { status } = await w.call("GET", `/v1/catalog/opportunities?cursor=${Buffer.from(inside).toString("base64url")}`);
      expect([200, 400], inside).toContain(status);
    }
  });
});
