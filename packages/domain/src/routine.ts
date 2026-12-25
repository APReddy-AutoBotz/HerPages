import { addDays, weekdayOf, type CivilDate } from "./civil-date.js";

export interface RoutineRule {
  /** 0 = Sunday to 6 = Saturday. */
  weekdays: number[];
  /** Wall-clock time where the person is, `HH:mm`. */
  time: string;
}

export interface QuietHours {
  enabled: boolean;
  from: string;
  to: string;
}

export interface Occurrence {
  /** One key per calendar day, so travelling or a clock change cannot create a duplicate. */
  key: CivilDate;
  date: CivilDate;
  time: string;
  /** Set when quiet hours moved the reminder. */
  movedFrom: string | null;
}

export function isValidTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function inQuietHours(time: string, quiet: QuietHours): boolean {
  if (!quiet.enabled || quiet.from === quiet.to) return false;
  return quiet.from < quiet.to ? time >= quiet.from && time < quiet.to : time >= quiet.from || time < quiet.to;
}

/**
 * Upcoming occurrences in wall-clock terms. A reminder inside quiet hours moves
 * to when they end; its key stays on the day it belongs to.
 */
export function occurrences(rule: RoutineRule, quiet: QuietHours, from: CivilDate, days: number): Occurrence[] {
  if (!isValidTime(rule.time)) throw new Error("Invalid routine time");
  const result: Occurrence[] = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(from, i);
    if (!rule.weekdays.includes(weekdayOf(day))) continue;
    if (inQuietHours(rule.time, quiet)) {
      const nextDay = rule.time >= quiet.to;
      result.push({ key: day, date: nextDay ? addDays(day, 1) : day, time: quiet.to, movedFrom: rule.time });
    } else {
      result.push({ key: day, date: day, time: rule.time, movedFrom: null });
    }
  }
  return result;
}
