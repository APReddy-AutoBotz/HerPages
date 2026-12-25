import { en, type Copy } from "./en";

/** Telugu joins here once a person has reviewed the critical text (FR-060). */
export const copy: Copy = en;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** `2026-08-14` becomes `14 August 2026`. */
export function longDate(civil: string): string {
  const [year, month, day] = civil.slice(0, 10).split("-").map(Number);
  return `${day} ${MONTHS[(month ?? 1) - 1]} ${year}`;
}

export function monthAndYear(civil: string): string {
  const [year, month] = civil.split("-").map(Number);
  return `${MONTHS[(month ?? 1) - 1]} ${year}`;
}

/** Deadlines are shown in the listing's own time zone, which is named. */
export function deadlineText(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));
  return `${parts} (${timeZone === "Asia/Kolkata" ? "India time" : timeZone})`;
}
