/** Put-away tasks under the day they come back. */

import { daysBetween, shortDate } from '../core/dates.ts';
import { isAvailable, isOpen } from '../core/rank.ts';
import type { Day, Task } from '../core/types.ts';
import type { SessionState } from './session.ts';

const LAST = Number.MAX_SAFE_INTEGER;

/** What the lists say and order differently. */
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

/** The open tasks that no card of today is about. One that was finished for this time is away, though its card is still in the run. */
export function awayFromRun({ tasks, run, position, today }: Pick<SessionState, 'tasks' | 'run' | 'position' | 'today'>): Task[] {
  const onCards = new Set(run.filter(({ task }, index) => index >= position || isAvailable(task, today)).map(({ task }) => task.id));
  return tasks.filter((task) => isOpen(task) && !onCards.has(task.id));
}

/** The first `shown` tasks, the nearest day first and what waits on someone last. Under a heading they keep the order they came in. */
export function byReturnDay(tasks: readonly Task[], today: Day, words: ReturnWords, shown: number): ReturnGroup[] {
  const rows = tasks.map((task) => ({ task, ...returnOf(task, today, words) })).sort((a, b) => a.place - b.place);
  const groups = new Map<number, ReturnGroup>();
  for (const { task, place, heading } of rows.slice(0, shown)) {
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
