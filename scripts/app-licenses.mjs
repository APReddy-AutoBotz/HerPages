// Writes down whose work is in the phone app, with the license texts, for the screen that shows them.
// Usage: node scripts/app-licenses.mjs          writes the file
//        node scripts/app-licenses.mjs --check  fails when the file no longer matches the app
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const mobile = join(root, "apps/mobile");
const target = join(mobile, "src/features/licenses.json");

/** Everything that Metro put into the two apps, by the folder it came from. */
function packagesInTheApps() {
  const out = mkdtempSync(join(tmpdir(), "app-licenses-"));
  try {
    execFileSync("npx", ["expo", "export", "--platform", "android", "--platform", "ios", "--source-maps", "external", "--output-dir", out],
      { cwd: mobile, stdio: ["ignore", "ignore", "inherit"] });
    const folders = new Set();
    for (const file of readdirSync(out, { recursive: true }).filter((name) => name.endsWith(".map"))) {
      for (const source of JSON.parse(readFileSync(join(out, file), "utf8")).sources) {
        const at = source.lastIndexOf("node_modules/");
        if (at < 0) continue;
        const [scope, name] = source.slice(at + "node_modules/".length).split("/");
        folders.add(source.slice(0, at) + "node_modules/" + (scope.startsWith("@") ? `${scope}/${name}` : scope));
      }
    }
    return folders;
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}
/** Libraries that only bring code for the phone itself never show up in Metro's list. */
function packagesWithPhoneCode() {
  const { dependencies } = JSON.parse(readFileSync(join(mobile, "package.json"), "utf8"));
  return Object.keys(dependencies).filter((name) => !name.startsWith("@herpages/")).map((name) => join(mobile, "node_modules", name));
}
const textIn = (folder) => {
  const names = readdirSync(folder).filter((name) => /^(licen[cs]e|copying|notice)/i.test(name) && !/\.(js|json)$/.test(name)).sort();
  return names.map((name) => readFileSync(join(folder, name), "utf8").replace(/\r/g, "").trim()).join("\n\n");
};

/** The license of the project a package belongs to, where the package itself came without the text. */
const FROM = [[/^(@expo\/|expo-)/, "expo"], [/^@react-native\//, "react-native"]];
const mit = (holder) => `MIT License

Copyright (c) ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

const texts = new Map();
const parts = new Map();
/** The authors broke their lines for a wide screen. Only breaks in the middle of a sentence go, no word does. */
const flowing = (text) => text.replace(/^(.{50,})\n[ \t]*(?=\S)(?![*-] |\(?[\da-z]{1,2}[.)]|Copyright)/gm, "$1 ").replace(/[ \t]+$/gm, "");
const add = (name, original) => {
  if (!original) throw new Error(`No license text for ${name}`);
  let text = original;
  for (let before = ""; before !== text;) { before = text; text = flowing(text); }
  if (!texts.has(text)) texts.set(text, texts.size);
  parts.set(name, texts.get(text));
};

for (const folder of [...packagesInTheApps()].map((name) => join(root, name)).concat(packagesWithPhoneCode())) {
  const real = realpathSync(folder);
  const { name, license, author } = JSON.parse(readFileSync(join(real, "package.json"), "utf8"));
  const project = FROM.find(([pattern]) => pattern.test(name))?.[1];
  const holder = (typeof author === "string" ? author : author?.name)?.replace(/ <.*/, "");
  add(name, textIn(real) || (project ? textIn(join(mobile, "node_modules", project)) : license === "MIT" && holder ? mit(holder) : ""));
}
// Parts that are not packages of their own.
const sqlite = readFileSync(join(mobile, "node_modules/expo-sqlite/vendor/sqlcipher/sqlite3.c"), "utf8");
add("SQLCipher", sqlite.match(/\*\* (Copyright \(c\) [\d-]+, ZETETIC LLC[\s\S]*?)\n\*\*\n\*\//)?.[1].replace(/^\*\* ?/gm, ""));
add("Anek Latin, Anek Telugu", readFileSync(join(mobile, "assets/fonts/Anek-OFL.txt"), "utf8").replace(/\r/g, "").trim());
add("Tiro Telugu", readFileSync(join(mobile, "assets/fonts/Tiro-OFL.txt"), "utf8").replace(/\r/g, "").trim());

const names = [...parts.keys()].sort((a, b) => a.replace(/^@/, "").localeCompare(b.replace(/^@/, ""), "en"));
const used = [...new Set(names.map((name) => parts.get(name)))];
const all = [...texts.keys()];
const result = `${JSON.stringify({ parts: names.map((name) => [name, used.indexOf(parts.get(name))]), texts: used.map((i) => all[i]) }, null, 1)}\n`;
if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf8") !== result) {
    console.error("The libraries in the app have changed. Run: node scripts/app-licenses.mjs");
    process.exit(1);
  }
} else {
  writeFileSync(target, result);
}
console.log(`${names.length} parts, ${used.length} license texts.`);
