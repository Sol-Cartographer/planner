/**
 * The dread record: what the user expected a task to feel like, next to how it felt.
 *
 * Anxiety predicts worse than what happens. Showing the user their own numbers
 * side by side is evidence they can trust, because it is theirs.
 */

import { daysBetween } from './dates.ts';
import type { Day, Task } from './types.ts';

const DECIMAL_SHIFT = 10;

export interface DreadEntry {
  title: string;
  expected: number;
  felt: number;
}

export interface DreadRecord {
  entries: DreadEntry[];
  averageExpected: number | null;
  averageFelt: number | null;
}

interface RatedTask extends DreadEntry {
  done: Day;
}

function ratedTasks(tasks: readonly Task[]): RatedTask[] {
  const rated: RatedTask[] = [];
  for (const { title, expected, felt, done } of tasks) {
    if (done !== null && expected !== null && felt !== null) {
      rated.push({ title, expected, felt, done });
    }
  }
  return rated;
}

/** The mean rounded to one decimal, or null for an empty list. */
function average(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((total, value) => total + value, 0);
  return Math.round((sum / values.length) * DECIMAL_SHIFT) / DECIMAL_SHIFT;
}

/**
 * The finished tasks that have both ratings, most recently finished first, at
 * most `limit`, with the two averages over exactly those entries (null when
 * there are none). A task with only one rating is left out: there is nothing
 * to compare.
 */
export function dreadRecord(tasks: readonly Task[], limit: number): DreadRecord {
  const entries = ratedTasks(tasks)
    .sort((a, b) => daysBetween(a.done, b.done))
    .slice(0, Math.max(0, limit))
    .map(({ title, expected, felt }) => ({ title, expected, felt }));

  return {
    entries,
    averageExpected: average(entries.map((entry) => entry.expected)),
    averageFelt: average(entries.map((entry) => entry.felt)),
  };
}
