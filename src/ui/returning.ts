/** Put-away tasks under the day they come back, for the designs that list them so. */

import { daysBetween, shortDate } from '../core/dates.ts';
import type { Day, Task } from '../core/types.ts';

/** How many put-away tasks a list shows. The rest stay as notes, so that it never reads as a backlog. */
export const PUT_AWAY_SHOWN = 8;

const LAST = Number.MAX_SAFE_INTEGER;

/** What the designs say and order differently. */
export interface ReturnWords {
  /** Over the tasks that could be any day, and whether those lead the list or close it. */
  anyDay: string;
  anyDayFirst: boolean;
  /** Before a date, as in `Back on 19 Dec`. */
  back: string;
}

export interface ReturnGroup {
  heading: string;
  tasks: Task[];
}

/** The first few tasks, the nearest day first and what waits on someone last. Under a heading they keep the order they came in. */
export function byReturnDay(tasks: readonly Task[], today: Day, words: ReturnWords): ReturnGroup[] {
  const rows = tasks.map((task) => ({ task, ...returnOf(task, today, words) })).sort((a, b) => a.place - b.place);
  const groups = new Map<number, ReturnGroup>();
  for (const { task, place, heading } of rows.slice(0, PUT_AWAY_SHOWN)) {
    const group = groups.get(place) ?? { heading, tasks: [] };
    group.tasks.push(task);
    groups.set(place, group);
  }
  return [...groups.values()];
}

/** The heading a task goes under, and its place in the list, which is the days until it comes back. */
function returnOf({ waitingOn, reviewOn }: Task, today: Day, words: ReturnWords): { heading: string; place: number } {
  if (waitingOn !== null) return { heading: 'Waiting on someone', place: LAST };
  const days = reviewOn === null ? 0 : daysBetween(today, reviewOn);
  if (reviewOn === null || days <= 0) return { heading: words.anyDay, place: words.anyDayFirst ? 0 : LAST - 1 };
  return { heading: days === 1 ? 'Back tomorrow' : `${words.back} ${shortDate(reviewOn)}`, place: days };
}
