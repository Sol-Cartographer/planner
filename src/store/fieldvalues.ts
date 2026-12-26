/** Reading the values of a note's properties. People type them by hand, so what cannot be read counts as not there. */

import { minuteOfDay } from '../core/alerts.ts';
import { parseDay } from '../core/dates.ts';
import { timeOf } from '../core/dayplan.ts';
import type { Day, Moment } from '../core/types.ts';

/** A number in digits and nothing else, which is all that makes text a number here. */
const NUMBER_AS_TEXT = /^\s*-?\d+(?:\.\d+)?\s*$/;

/** A day, and behind it the time: `2026-12-25T09:12:00`, `2026-12-25 9:12`. A time that goes on with `am` or `pm` is not read. */
const DAY_AND_TIME = /^([\d-]+)(?:[T ]+(\d{1,2}:\d{2})(:[0-5]\d)?(?![:\d]*\s*[ap]\.?m))?/i;

export function readText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

export function readDay(value: unknown): Day | null {
  return typeof value === 'string' ? parseDay(value) : null;
}

/** Without a time that can be read it is only the day. */
export function readMoment(value: unknown): Moment | null {
  const [, date = '', time = '', seconds = ':00'] = DAY_AND_TIME.exec(readText(value) ?? '') ?? [];
  const day = parseDay(date);
  const minute = minuteOfDay(time);
  return day === null || minute === null ? day : `${day}T${timeOf(minute)}${seconds}`;
}

/** Text counts when it is a number written out: Obsidian's property panel may save what is typed as `"30"`. */
export function readNumber(value: unknown): number | null {
  if (typeof value === 'string') return NUMBER_AS_TEXT.test(value) ? Number(value) : null;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function readCount(value: unknown): number {
  return Math.max(0, Math.round(readNumber(value) ?? 0));
}
