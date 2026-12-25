/** Reading the values of a note's properties. People type them by hand, so what cannot be read counts as not there. */

import { parseDay } from '../core/dates.ts';
import type { Day } from '../core/types.ts';

/** A number in digits and nothing else, which is all that makes text a number here. */
const NUMBER_AS_TEXT = /^\s*-?\d+(?:\.\d+)?\s*$/;

export function readText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

export function readDay(value: unknown): Day | null {
  return typeof value === 'string' ? parseDay(value) : null;
}

/** Text counts when it is a number written out: Obsidian's property panel may save what is typed as `"30"`. */
export function readNumber(value: unknown): number | null {
  if (typeof value === 'string') return NUMBER_AS_TEXT.test(value) ? Number(value) : null;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function readCount(value: unknown): number {
  return Math.max(0, Math.round(readNumber(value) ?? 0));
}
