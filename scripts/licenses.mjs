// Fails when a package comes with a license nobody has agreed to. Usage: node scripts/licenses.mjs
import { execFileSync } from "node:child_process";

const AGREED = new Set([
  "MIT", "ISC", "0BSD", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "BlueOak-1.0.0", "Unlicense", "CC0-1.0", "Python-2.0",
  "MIT AND Apache-2.0", "(MIT OR Apache-2.0)", "(MIT OR CC0-1.0)", "(BSD-3-Clause OR GPL-2.0)",
]);
/** Agreed for these packages only; the reasons are in docs/04-trust/DEPENDENCIES.md. */
const ONLY = { "MPL-2.0": /^(lightningcss|axe-core|@axe-core\/)/, "LGPL-3.0-or-later": /^@img\/sharp-libvips-/, "CC-BY-4.0": /^caniuse-lite$/ };

const listed = JSON.parse(execFileSync("pnpm", ["licenses", "list", "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
const refused = Object.entries(listed).flatMap(([license, packages]) =>
  packages.filter(({ name }) => !AGREED.has(license) && !ONLY[license]?.test(name)).map(({ name }) => `${name}: ${license}`));
if (refused.length > 0) {
  console.error(`Nobody has agreed to these licenses:\n${refused.join("\n")}`);
  process.exit(1);
}
console.log(`${Object.values(listed).flat().length} packages, ${Object.keys(listed).length} kinds of license, all agreed.`);
