import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const FOLDER = fileURLToPath(new URL("../..", import.meta.url));

/** Plain Node, started the way "pnpm project:..." starts it, with nothing of vitest's own loading. */
function plainNode(script: string) {
  const { NODE_OPTIONS: _, ...clean } = process.env;
  return spawnSync(process.execPath, ["--input-type=module", "-e", script], { cwd: FOLDER, env: clean, encoding: "utf8" });
}

test("the commands are started through the one file that lets Node read TypeScript", () => {
  expect(readFileSync(`${FOLDER}/run.mjs`, "utf8")).toMatch(/^import "\.\/typescript\.mjs";$/m);
});

// "pnpm project:try" records the words the phone app shows. On a Windows laptop with Node 24, 2027-01-02, it
// could not read them: the app's files are not ES modules, and Node was taught only those.
test("plain Node can read the words the phone app shows", () => {
  const ran = plainNode(`
    await import("./typescript.mjs");
    const loaded = await import("../../apps/mobile/src/copy/notices.js");
    const agreements = loaded.agreements ?? loaded.default.agreements;
    console.log(Object.keys(agreements).sort().join(","));
  `);
  expect(ran.stderr).toBe("");
  expect(ran.stdout.trim()).toBe(
    "adult_ai_selected,adult_community,adult_safety_session,child_history,encrypted_backup,program_application");
}, 30_000);

test("a command that does not exist is refused in plain words, with no TypeScript error", () => {
  const ran = spawnSync(process.execPath, ["run.mjs", "constructor"], { cwd: FOLDER, encoding: "utf8" });
  expect(ran.status).toBe(1);
  expect(ran.stderr).toContain("pnpm project:setup");
  expect(ran.stderr).not.toContain("Error");
}, 30_000);
