/** Milliseconds between UTC and the clock of a time zone at a given moment. */
const offsetAt = (date: Date, timeZone: string): number => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)!.value);
  const clock = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return clock - Math.floor(date.getTime() / 1000) * 1000;
};

/** The moment when the clock of a time zone reads `text` (2026-12-30T10:00), or null if it isn't a date. */
export const fromLocalTime = (text: string, timeZone: string): Date | null => {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{1,3})?)?$/.test(text)) return null;

  const clock = new Date(`${text}Z`);
  // JavaScript turns February 31 into March 3.
  if (Number.isNaN(clock.getTime()) || !clock.toISOString().startsWith(text)) return null;

  // The offset depends on the moment being looked for, so the first answer is only an estimate.
  const estimate = new Date(clock.getTime() - offsetAt(clock, timeZone));
  return new Date(clock.getTime() - offsetAt(estimate, timeZone));
};

/** What the clock of a time zone reads, in the format of `<input type="datetime-local">`. */
export const toLocalTime = (date: Date, timeZone: string): string =>
  new Date(date.getTime() + offsetAt(date, timeZone))
    .toISOString()
    .slice(0, -1)
    .replace(/(:00)?\.000$/, "");
