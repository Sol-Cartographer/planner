/** Tasks that come back: how often, in the words of a note, and when the next time is. */

import { addDays, addMonths, daysBetween } from './dates.ts';
import { daysOfWork, isFinishedSince } from './rank.ts';
import { workMinutes } from './tasks.ts';
import type { Day, Task } from './types.ts';

type Unit = 'day' | 'week' | 'month' | 'year';

interface Rhythm {
  count: number;
  unit: Unit;
}

const IN_ONE_WORD: Record<string, string> = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' };
const IN_WORDS = /^(?:every ?)?(?:(\w+) )?(day|week|month|year)s?$/;
const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** With a larger number the next date could be one that no note can hold. */
const LARGEST_NUMBER = 999;

const MOST_DAYS: Record<Unit, number> = { day: 1, week: 7, month: 31, year: 366 };

function countIn(word: string): number {
  if (word === 'other') return 2;
  return NUMBERS.includes(word) ? NUMBERS.indexOf(word) + 1 : Number(word);
}

function rhythmIn(text: string): Rhythm | null {
  const words = text.trim().toLowerCase().replace(/\s+/g, ' ');
  const [, number = '1', unit] = IN_WORDS.exec(IN_ONE_WORD[words] ?? words) ?? [];
  const count = countIn(number);
  const isRead = unit !== undefined && Number.isInteger(count) && count >= 1 && count <= LARGEST_NUMBER;
  return isRead ? { count, unit: unit as Unit } : null;
}

/** How often, however it was typed, in the words Focus uses: `every week`, `every 2 weeks`. Null when it cannot be read. */
export function howOften(text: string): string | null {
  const rhythm = rhythmIn(text);
  if (rhythm === null) return null;
  const { count, unit } = rhythm;
  return count === 1 ? `every ${unit}` : `every ${count} ${unit}s`;
}

/** The day so many times later, or earlier. */
function moved(day: Day, { count, unit }: Rhythm, times: number): Day {
  switch (unit) {
    case 'day':
      return addDays(day, count * times);
    case 'week':
      return addDays(day, count * times * 7);
    case 'month':
      return addMonths(day, count * times);
    case 'year':
      return addMonths(day, count * times * 12);
  }
}

/** The first date of the row that is past today and, unless it `mayStay`, past the one it is now. */
function dateAhead(due: Day, rhythm: Rhythm, today: Day, mayStay: boolean): Day {
  // Begins a little short of today, because a date can be years old.
  let times = Math.max(mayStay ? 0 : 1, Math.floor(daysBetween(due, today) / (rhythm.count * MOST_DAYS[rhythm.unit])));
  while (moved(due, rhythm, times) <= today) times += 1;
  return moved(due, rhythm, times);
}

/**
 * When a task that is finished today comes back, and its date from then on; null for one that is done once. Without a
 * date that is counted from today. A date moves on in whole steps, and the task is back in time for the work.
 */
export function nextTime(task: Task, today: Day): { due: Day | null; reviewOn: Day } | null {
  const rhythm = task.comesBack === null ? null : rhythmIn(task.comesBack);
  if (rhythm === null) return null;
  if (task.due === null) return { due: null, reviewOn: moved(today, rhythm, 1) };

  // Finished once more on the same day, its date has moved on already, and a second step would pass one over.
  const due = dateAhead(task.due, rhythm, today, isFinishedSince(task, today));
  const inTime = addDays(due, -daysOfWork(workMinutes(task)));
  const tomorrow = addDays(today, 1);
  return { due, reviewOn: inTime > tomorrow ? inTime : tomorrow };
}

/** The date one step back, where the last finish took it from. */
export function dateBefore(task: Task): Day | null {
  const rhythm = task.comesBack === null ? null : rhythmIn(task.comesBack);
  return rhythm === null || task.due === null ? task.due : moved(task.due, rhythm, -1);
}
