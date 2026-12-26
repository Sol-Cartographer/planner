/**
 * Calendar-day arithmetic.
 *
 * A `Day` is a local calendar day with no time attached. Every calculation here
 * goes through local noon, because midnight is where daylight-saving changes
 * bite: a day can be 23 or 25 hours long, and noon is never moved off its date.
 */

import type { Day, Moment } from './types.ts';

const NOON_HOUR = 12;
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;
const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** A day as people write it by hand: four-digit year, then month and date with or without a leading zero. */
const WRITTEN_DAY = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

/** Noon on the given day, optionally moved by a number of days. */
function localNoon(day: Day, daysLater = 0): Date {
  const year = Number(day.slice(0, 4));
  const monthIndex = Number(day.slice(5, 7)) - 1;
  const date = Number(day.slice(8, 10));
  return new Date(year, monthIndex, date + daysLater, NOON_HOUR);
}

/**
 * The local calendar day of a moment, as `YYYY-MM-DD`.
 * Local, never UTC: late in the evening the UTC date is already tomorrow,
 * and a planner that is a day ahead of its user is wrong.
 */
export function toDay(date: Date): Day {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;
}

export function toMoment(date: Date): Moment {
  return `${toDay(date)}T${pad(date.getHours(), 2)}:${pad(date.getMinutes(), 2)}:${pad(date.getSeconds(), 2)}`;
}

export function dayOf(moment: Moment): Day {
  return moment.slice(0, 'YYYY-MM-DD'.length);
}

/** The time of a moment as `HH:MM`, or empty when it is only a day. */
export function clockTimeOf(moment: Moment): string {
  return moment.slice('YYYY-MM-DDT'.length, 'YYYY-MM-DDTHH:MM'.length);
}

/** The minute of the day at a moment, by the clock on the wall. */
export function minuteAt(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

/**
 * Reads a hand-written day such as `2026-12-05` or `2026-12-5`.
 * Returns it in the standard form, or null when the text is not a real
 * calendar date (30 February is refused, not rolled into March), so a typo in
 * a note can never become a wrong deadline.
 */
export function parseDay(text: string): Day | null {
  const match = WRITTEN_DAY.exec(text.trim());
  if (match === null) return null;

  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const date = Number(match[3]);
  const parsed = new Date(year, monthIndex, date, NOON_HOUR);
  const isRealDate =
    parsed.getFullYear() === year && parsed.getMonth() === monthIndex && parsed.getDate() === date;
  return isRealDate ? toDay(parsed) : null;
}

/** The day `count` days after `day`; a negative count goes back. */
export function addDays(day: Day, count: number): Day {
  return toDay(localNoon(day, count));
}

/** 31 for the 31st of any month. */
export function dayOfMonth(day: Day): number {
  return localNoon(day).getDate();
}

/** That day of the month `count` months later, the same one unless said otherwise, or the last of a month that is too short to have it. */
export function addMonths(day: Day, count: number, wanted = dayOfMonth(day)): Day {
  const date = localNoon(day);
  const lastOfMonth = new Date(date.getFullYear(), date.getMonth() + count + 1, 0, NOON_HOUR);
  return toDay(new Date(lastOfMonth.setDate(Math.min(wanted, lastOfMonth.getDate()))));
}

/**
 * Whole days from `from` to `to`: positive when `to` is later, zero for the same day.
 * Noon to noon is within an hour of a whole number of days even across a
 * daylight-saving change, so rounding gives the exact count.
 */
export function daysBetween(from: Day, to: Day): number {
  const milliseconds = localNoon(to).getTime() - localNoon(from).getTime();
  return Math.round(milliseconds / MILLISECONDS_PER_DAY);
}

/** A day for display, like `22 Dec`. A day that cannot be read is shown as it was written. */
export function shortDate(day: Day): string {
  const date = localNoon(day);
  const monthName = MONTH_NAMES[date.getMonth()];
  return monthName === undefined ? day : `${date.getDate()} ${monthName}`;
}

/** `Friday`. */
export function weekdayName(day: Day): string {
  return WEEKDAY_NAMES[localNoon(day).getDay()] ?? '';
}

/** A day as one says it after a time or a verb: `today`, `tomorrow`, `on Saturday 26 Dec`. */
export function whenWords(day: Day, today: Day): string {
  const days = daysBetween(today, day);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `on ${weekdayName(day)} ${shortDate(day)}`;
}
