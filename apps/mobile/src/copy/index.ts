import { civilDateOf } from "@herpages/domain";
import { copy, language } from "./languages";

export type { Copy } from "./en";
export { copy, language, offered, PREVIEW, speak, type Language } from "./languages";

const monthOf = (month: number | undefined) => copy.dates.months[(month ?? 1) - 1]!;

/** `2026-08-14` becomes `14 August 2026`. */
export function longDate(civil: string): string {
  const [year, month, day] = civil.slice(0, 10).split("-").map(Number);
  return `${day} ${monthOf(month)} ${year}`;
}

/** `14 August`, for today, when the year goes without saying. */
export function dayAndMonth(civil: string): string {
  const [, month, day] = civil.split("-").map(Number);
  return `${day} ${monthOf(month)}`;
}

/** The two short pieces that stand beside a Page or a deadline: `14` and `Aug`. */
export function dayAndShortMonth(civil: string): { day: string; month: string } {
  const [, month, day] = civil.slice(0, 10).split("-").map(Number);
  return { day: String(day), month: copy.dates.shortMonths[(month ?? 1) - 1]! };
}

export function monthAndYear(civil: string): string {
  const [year, month] = civil.split("-").map(Number);
  return `${monthOf(month)} ${year}`;
}

/** `14 August 2026`, from a moment, by this phone's own clock. */
export const dayOf = (iso: string) => longDate(civilDateOf(new Date(iso)));

/** `18:05`, and with the date when it is not today. */
export function momentOf(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const time = `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
  return civilDateOf(at) === civilDateOf(now) ? time : `${time}, ${dayOf(iso)}`;
}

/** Deadlines are shown in the listing's own time zone, which is named. */
export function deadlineText(iso: string, timeZone: string): string {
  const place = `(${timeZone === "Asia/Kolkata" ? copy.dates.indiaTime : timeZone})`;
  const at = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone, ...options }).format(new Date(iso));
  if (language() === "te") return `${longDate(new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(iso)))}, ${at({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" })} ${place}`;
  return `${at({ day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true })} ${place}`;
}
