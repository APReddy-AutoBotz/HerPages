import { readFileSync } from "node:fs";
import { Ajv2020, type ValidateFunction } from "ajv/dist/2020.js";
import formats from "ajv-formats";

const read = (path: string) => JSON.parse(readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8"));
const api = read("docs/03-architecture/openapi.json");
// openapi.json points at the shared contract files by path; give those paths a home.
const ajv = new Ajv2020({ strict: false, allErrors: true });
(formats as unknown as (a: Ajv2020) => void)(ajv);
const BASE = "https://contract.test/docs/03-architecture/openapi.json";
for (const name of ["opportunity", "consent-receipt"]) {
  const { $id: _, ...schema } = read(`contracts/${name}.schema.json`);
  ajv.addSchema(schema, `https://contract.test/contracts/${name}.schema.json`);
}
ajv.addSchema(api, BASE);

const pointer = (text: string) => text.replaceAll("~", "~0").replaceAll("/", "~1").replaceAll("{", "%7B").replaceAll("}", "%7D");
const compiled = new Map<string, ValidateFunction>();
const check = (path: string, body: unknown, what: string) => {
  let validate = compiled.get(path);
  if (!validate) compiled.set(path, (validate = ajv.compile({ $ref: `${BASE}#${path}` })));
  if (!validate(body)) throw new Error(`${what} does not match the contract: ${ajv.errorsText(validate.errors)}`);
};

export const operations: { method: string; path: string }[] = Object.entries<Record<string, unknown>>(api.paths).flatMap(
  ([path, methods]) => Object.keys(methods).filter((m) => m !== "parameters").map((m) => ({ method: m.toUpperCase(), path })));

export function contractCheck(method: string, url: string, status: number, body: unknown): void {
  const actual = url.split("?")[0]!;
  const path = Object.keys(api.paths).find((p) =>
    new RegExp(`^${p.replace(/\{\w+\}/g, "[^/]+")}$`).test(actual) && api.paths[p][method.toLowerCase()]);
  if (!path) return;
  const what = `${method} ${path} (${status})`;
  if (status >= 400) return check("/components/schemas/Error", body, what);
  const response = api.paths[path][method.toLowerCase()].responses[String(status)];
  if (!response) throw new Error(`${what} is not a documented answer`);
  if (!response.content) {
    if (body !== null) throw new Error(`${what} should have no body`);
    return;
  }
  check(`/paths/${pointer(path)}/${method.toLowerCase()}/responses/${status}/content/application~1json/schema`, body, what);
}
