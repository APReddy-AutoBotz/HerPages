/**
 * Civil dates are plain `YYYY-MM-DD` strings. Birthdays and Page dates are
 * calendar facts, not instants, so they never pass through a UTC timestamp.
 */
export type CivilDate = string;

const PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
}

export function parseCivilDate(value: string): { year: number; month: number; day: number } | null {
  const match = PATTERN.exec(value.trim());
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 1880 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

/** The calendar date where the person is, read from local clock fields. */
export function civilDateOf(date: Date): CivilDate {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(value: CivilDate, days: number): CivilDate {
  const parts = parseCivilDate(value);
  if (!parts) throw new Error("Invalid civil date");
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return shifted.toISOString().slice(0, 10);
}

/** 0 = Sunday. */
export function weekdayOf(value: CivilDate): number {
  const parts = parseCivilDate(value);
  if (!parts) throw new Error("Invalid civil date");
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
}

/**
 * Completed years on `today`. A 29 February birthday completes a year on
 * 1 March in common years, so nobody is treated as older than they are.
 */
export function ageOn(birthDate: CivilDate, today: CivilDate): number | null {
  const birth = parseCivilDate(birthDate);
  const now = parseCivilDate(today);
  if (!birth || !now || birthDate > today) return null;
  const hadBirthday = now.month > birth.month || (now.month === birth.month && now.day >= birth.day);
  return now.year - birth.year - (hadBirthday ? 0 : 1);
}
