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

/** Quiet hours move a time to when they end, which can be the next morning. */
function afterQuiet(time: string, quiet: QuietHours): { time: string; nextDay: boolean; moved: boolean } {
  if (!inQuietHours(time, quiet)) return { time, nextDay: false, moved: false };
  return { time: quiet.to, nextDay: time >= quiet.to, moved: true };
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
    const { time, nextDay, moved } = afterQuiet(rule.time, quiet);
    result.push({ key: day, date: nextDay ? addDays(day, 1) : day, time, movedFrom: moved ? rule.time : null });
  }
  return result;
}

export interface WeeklyReminder {
  /** 0 = Sunday to 6 = Saturday. */
  weekday: number;
  time: string;
}

/** An iPhone keeps at most 64 planned notifications for an app. */
const MOST_REMINDERS = 60;

/**
 * The weekly moments when the phone should make itself heard. Two routines at one moment
 * need one reminder, because it never says what it is for.
 */
export function weeklyReminders(routines: { rule: RoutineRule; enabled: boolean }[], quiet: QuietHours): WeeklyReminder[] {
  const moments = new Map<string, WeeklyReminder>();
  for (const { rule, enabled } of routines) {
    if (!enabled) continue;
    const { time, nextDay } = afterQuiet(rule.time, quiet);
    for (const day of rule.weekdays) {
      const weekday = nextDay ? (day + 1) % 7 : day;
      moments.set(`${weekday} ${time}`, { weekday, time });
    }
  }
  return [...moments.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).slice(0, MOST_REMINDERS).map(([, moment]) => moment);
}
