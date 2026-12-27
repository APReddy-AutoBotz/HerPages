import { expect, it } from "vitest";
import { connection } from "../database.js";

it("only reaches a database across a network with a certificate it knows", () => {
  expect(() => connection("postgres://hp_api_login:x@db.example:5432/postgres")).toThrow(/DATABASE_CA/);
  // Asking for encryption in the address alone does not prove who answers.
  expect(() => connection("postgres://hp_api_login:x@db.example:5432/postgres?sslmode=require")).toThrow(/DATABASE_CA/);
  expect(connection("postgres://hp_api_login:x@db.example:5432/postgres", "certificate")).toMatchObject({ ssl: { ca: "certificate", rejectUnauthorized: true } });
  expect(connection("postgres://hp_api_login@127.0.0.1:5432/postgres").ssl).toBeUndefined();
});
