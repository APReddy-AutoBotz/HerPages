import { HELP_RESOURCES } from "@herpages/catalog";
import { afterEach, describe, expect, it } from "vitest";
import { copy, deadlineText, longDate, speak } from "./index";
import { en } from "./en";
import { offered } from "./languages";
import { STILL_ENGLISH, te } from "./te";

type Line = { where: string; english: string; telugu: string };
const SAMPLE = ["‹1›", "‹2›", "‹3›"] as unknown as never[];

/** Every sentence with its place. Sentences with a name or a number in them are read with ‹1› in its place. */
function lines(english: unknown, telugu: unknown, where: string[] = []): Line[] {
  if (typeof english === "object" && english !== null) return Object.keys(english).flatMap((key) => lines((english as never)[key], (telugu as never)?.[key], [...where, key]));
  const read = (value: unknown) => (typeof value === "function" ? String((value as (...args: never[]) => string)(...SAMPLE)) : String(value));
  return [{ where: where.join("."), english: read(english), telugu: read(telugu) }];
}
const translated = Object.fromEntries(Object.entries(en).filter(([part]) => !(STILL_ENGLISH as readonly string[]).includes(part)));
const all = lines(translated, te);
const marks = (text: string) => (text.match(/\d+(?::\d+)?/g) ?? []).sort();

describe("TST-060: the Telugu draft", () => {
  afterEach(() => speak("en"));

  it("has a sentence for every English one, with the same numbers and names in it", () => {
    for (const { where, english, telugu } of all) {
      expect(marks(telugu), where).toEqual(marks(english));
      if (english.includes("HerPages")) expect(telugu, where).toContain("HerPages");
      expect(telugu, where).toBe(telugu.normalize("NFC").trim());
    }
  });

  it("holds no English except names that stay as they are", () => {
    const stays = /HerPages|Tele-MANAS|\bAI\b|Account and backup|Online with/g;
    for (const { where, telugu } of all) expect(telugu.replace(stays, ""), where).not.toMatch(/[A-Za-z]/);
  });

  it("names every help number and keeps the number itself", () => {
    for (const { id } of HELP_RESOURCES) expect(te.help.numbers[id]).toBeDefined();
    expect(te.help.emergency).toContain("112");
  });

  it("is never offered in a release until a person has checked it", () => {
    expect(offered(false, false)).toEqual(["en"]);
    expect(offered(false, true)).toEqual(["en", "te"]);
    expect(offered(true, false)).toEqual(["en", "te"]);
  });

  it("changes what is read everywhere, and leaves the words she agrees to in English", () => {
    const kept = copy.help;
    speak("te");
    expect(kept.title).toBe(te.help.title);
    expect(copy.routines.weekdays.map((day) => day)).toEqual(te.routines.weekdays);
    expect(copy.account.notice.join("")).toBe(en.account.notice.join(""));
    expect(longDate("2026-08-14")).toBe("14 ఆగస్టు 2026");
    expect(deadlineText("2026-08-14T11:30:00Z", "Asia/Kolkata")).toBe("14 ఆగస్టు 2026, 17:00 (భారత సమయం)");
    speak("en");
    expect(kept.title).toBe("Help");
    expect(deadlineText("2026-08-14T11:30:00Z", "Asia/Kolkata")).toMatch(/^14 August 2026 at 5:00\spm \(India time\)$/);
  });

  it("is written out for the person who checks it", async () => {
    const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\n/g, " ");
    const parts = Object.keys(translated).map((part) => {
      const rows = all.filter(({ where }) => where.split(".")[0] === part);
      return `## ${part}\n\n| Place | English | Telugu draft |\n|---|---|---|\n${rows.map((row) => `| ${row.where} | ${cell(row.english)} | ${cell(row.telugu)} |`).join("\n")}\n`;
    });
    const page = `# Telugu, for the person who checks it

**State: a draft written by a model on 2026-12-26. No person has checked it.** It is offered in preview builds only, with a line that says so.

How to check it: read every row, first the parts \`help\`, \`setup\`, \`blocked\`, \`copies\`, \`openCopy\` and \`privacy\`, because a wrong word there can cost somebody her Pages or delay help. ‹1› stands for a name, a date or a number. Is the meaning the same? Would a grandmother and a student both understand it? Is it polite without being stiff? Corrections go into \`apps/mobile/src/copy/te.ts\`; this page is made from that file by \`pnpm --filter @herpages/mobile test -u\`. When every row is right, write your name and the date here and set \`TELUGU_CHECKED\` in \`languages.ts\`.

| Checked by | Date | Remarks |
|---|---|---|
| nobody yet | | |

Everything that needs an account is still in English, because the exact words she agrees to there are recorded. Listings, activities and the sample people are English as well.

${parts.join("\n")}`;
    await expect(page).toMatchFileSnapshot("../../../../docs/02-design/TELUGU_REVIEW.md");
  });
});
