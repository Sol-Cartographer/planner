/**
 * Start-by days: when a task has to be begun, not when it is due.
 *
 * A due date says nothing until it is too late. The start-by day turns a
 * deadline into the day on which starting is still comfortable.
 */

import { addDays, daysBetween } from './dates.ts';
import { daysOfWork, isOpen } from './rank.ts';
import { workMinutes } from './tasks.ts';
import type { Day, Task } from './types.ts';

/** Days kept free between finishing and the due date, for whatever goes wrong. */
export const SPARE_DAYS = 2;

/** One open task with a deadline, and whether its start-by day has passed. */
export interface Upcoming {
  task: Task;
  startBy: Day;
  late: boolean;
}

/**
 * The last comfortable day to begin a task: the due date, minus the days of
 * work, minus the spare days. Null when the task has no due date.
 */
export function startBy(task: Task): Day | null {
  if (task.due === null) return null;
  return addDays(task.due, -(daysOfWork(workMinutes(task)) + SPARE_DAYS));
}

/**
 * The open tasks with a due date, soonest start-by day first, at most `limit`.
 * Tasks that are waiting or put away are included: their deadline still comes.
 * `late` marks a start-by day that is already behind today.
 */
export function upcoming(tasks: readonly Task[], today: Day, limit: number): Upcoming[] {
  const entries: Upcoming[] = [];
  for (const task of tasks) {
    const day = startBy(task);
    if (isOpen(task) && day !== null) {
      entries.push({ task, startBy: day, late: daysBetween(day, today) > 0 });
    }
  }
  return entries
    .sort((a, b) => daysBetween(b.startBy, a.startBy))
    .slice(0, Math.max(0, limit));
}
