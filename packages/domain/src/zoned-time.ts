/** How far a time zone is from UTC at one instant, in minutes. Throws for an unknown zone. */
function offsetMinutes(instant: number, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" })
      .formatToParts(new Date(instant)).map((part) => [part.type, Number(part.value)]));
  const wall = Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!);
  return Math.round((wall - Math.floor(instant / 60_000) * 60_000) / 60_000);
}

/**
 * Turns a clock time somewhere ("2026-03-08T23:59") into an instant. A deadline belongs to
 * the organizer's clock, not the clock of whoever types it in. Returns null for a time that
 * does not exist, such as one skipped when summer time starts.
 */
export function instantOf(wallTime: string, timeZone: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(wallTime)) return null;
  const asUtc = Date.parse(`${wallTime}:00Z`);
  if (Number.isNaN(asUtc)) return null;
  try {
    const guess = asUtc - offsetMinutes(asUtc, timeZone) * 60_000;
    const instant = asUtc - offsetMinutes(guess, timeZone) * 60_000;
    return wallTimeOf(new Date(instant), timeZone) === wallTime ? new Date(instant) : null;
  } catch {
    return null;
  }
}

export function wallTimeOf(instant: Date, timeZone: string): string {
  return new Date(instant.getTime() + offsetMinutes(instant.getTime(), timeZone) * 60_000).toISOString().slice(0, 16);
}
