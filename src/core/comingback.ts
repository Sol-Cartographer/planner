/** Tasks that come back: how often, in the words of a note, and when the next time is. */

import { addDays, addMonths, dayOfMonth, daysBetween } from './dates.ts';
import { ordinal } from './island.ts';
import { daysOfWork, isFinishedSince } from './rank.ts';
import { workMinutes } from './tasks.ts';
import type { Day, Task } from './types.ts';

type Unit = 'day' | 'week' | 'month' | 'year';

interface Rhythm {
  count: number;
  unit: Unit;
  /** Which day of the month is meant, as in `on the 31st`. Where the rule does not say, it is the one its date is on. */
  onThe?: number;
}

const IN_ONE_WORD: Record<string, string> = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' };
const IN_WORDS = /^(?:every ?)?(?:(\w+) )?(day|week|month|year)s?$/;
const DAY_IN_WORDS = /^(?:the )?(\d+)(?:st|nd|rd|th)?$/;
const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** With a larger number the next date could be one that no note can hold. */
const LARGEST_NUMBER = 999;

const MOST_DAYS: Record<Unit, number> = { day: 1, week: 7, month: 31, year: 366 };

function countIn(word: string): number {
  if (word === 'other') return 2;
  return NUMBERS.includes(word) ? NUMBERS.indexOf(word) + 1 : Number(word);
}

/** Only these come back on a day of the month. */
function isByMonth(unit: string): boolean {
  return unit === 'month' || unit === 'year';
}

function rhythmIn(text: string): Rhythm | null {
  const [often = '', day] = text.trim().toLowerCase().replace(/\s+/g, ' ').split(' on ');
  const [, number = '1', unit] = IN_WORDS.exec(IN_ONE_WORD[often] ?? often) ?? [];
  const count = countIn(number);
  const isRead = unit !== undefined && Number.isInteger(count) && count >= 1 && count <= LARGEST_NUMBER;
  if (!isRead) return null;
  if (day === undefined) return { count, unit: unit as Unit };
  const onThe = Number(DAY_IN_WORDS.exec(day)?.[1]);
  return isByMonth(unit) && onThe >= 1 && onThe <= 31 ? { count, unit: unit as Unit, onThe } : null;
}

function inWords({ count, unit, onThe }: Rhythm): string {
  const often = count === 1 ? `every ${unit}` : `every ${count} ${unit}s`;
  return onThe === undefined ? often : `${often} on the ${ordinal(onThe)}`;
}

/** How often, however it was typed, in the words Focus uses: `every week`, `every 2 months on the 31st`. Null when it cannot be read. */
export function howOften(text: string): string | null {
  const rhythm = rhythmIn(text);
  return rhythm && inWords(rhythm);
}

/** The day so many times later, or earlier. */
function moved(day: Day, { count, unit, onThe }: Rhythm, times: number): Day {
  switch (unit) {
    case 'day':
      return addDays(day, count * times);
    case 'week':
      return addDays(day, count * times * 7);
    case 'month':
      return addMonths(day, count * times, onThe);
    case 'year':
      return addMonths(day, count * times * 12, onThe);
  }
}

/** The first date of the row that is past today and past the one it is now. */
function dateAhead(due: Day, rhythm: Rhythm, today: Day): Day {
  // Begins a little short of today, because a date can be years old.
  let times = Math.max(1, Math.floor(daysBetween(due, today) / (rhythm.count * MOST_DAYS[rhythm.unit])));
  while (moved(due, rhythm, times) <= today) times += 1;
  return moved(due, rhythm, times);
}

/** The rhythm after a step. The note holds only the next date, so once a month was too short, the rule says which day is meant. */
function afterStep(rhythm: Rhythm, from: Day, to: Day): Rhythm {
  const { unit, onThe = dayOfMonth(from) } = rhythm;
  return isByMonth(unit) && dayOfMonth(to) < onThe ? { ...rhythm, onThe } : rhythm;
}

/**
 * What a finish today makes of a task that comes back: its rhythm, its date, and when it is back; null for one that is done
 * once. Without a date that is counted from today. A date moves on in whole steps, and the task is back in time for the work.
 */
export function nextTime(task: Task, today: Day): (Pick<Task, 'comesBack' | 'due'> & { reviewOn: Day }) | null {
  const { comesBack, due } = task;
  const rhythm = comesBack === null ? null : rhythmIn(comesBack);
  if (rhythm === null) return null;
  if (due === null) return { comesBack, due, reviewOn: moved(today, rhythm, 1) };

  // Finished once more on the same day, its date has moved on already, and a second step would pass one over.
  const hasMovedOn = due > today && isFinishedSince(task, today);
  const next = hasMovedOn ? due : dateAhead(due, rhythm, today);
  const inTime = addDays(next, -daysOfWork(workMinutes(task)));
  const tomorrow = addDays(today, 1);
  return { comesBack: inWords(afterStep(rhythm, due, next)), due: next, reviewOn: inTime > tomorrow ? inTime : tomorrow };
}

/** The date one step back, where the last finish took it from. */
export function dateBefore(task: Task): Day | null {
  const rhythm = task.comesBack === null ? null : rhythmIn(task.comesBack);
  return rhythm === null || task.due === null ? task.due : moved(task.due, rhythm, -1);
}
