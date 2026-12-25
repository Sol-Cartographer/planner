/**
 * Which tasks can be worked on today, and in what order.
 *
 * The order is decided by pressure. It comes from slack, the days left before the due date minus
 * the days the work itself will take, so a long task due next week can press harder than a short
 * one due in three days. It also comes from how urgent the person says the task is, if they do.
 */

import { dayOf, daysBetween } from './dates.ts';
import { workMinutes } from './tasks.ts';
import type { Day, Moment, Task } from './types.ts';
import { pressureOfRating } from './urgency.ts';

/** A task skipped this many times is treated as dreaded even if the user never said so. */
export const DREAD_AFTER_DEFERRALS = 2;

/** How much real, focused work is assumed to fit in one day. Deliberately modest. */
export const FOCUSED_MINUTES_PER_DAY = 90;

const PRESSURE_WITHOUT_DUE_DATE = 10;
const PRESSURE_WITH_SLACK_TO_SPARE = 20;
const DREAD_BOOST = 5;

/** Pressure by days of slack, tightest first. A task takes the first band its slack fits. */
const SLACK_BANDS = [
  { slackUpTo: 0, pressure: 100 },
  { slackUpTo: 1, pressure: 80 },
  { slackUpTo: 3, pressure: 60 },
  { slackUpTo: 7, pressure: 40 },
];

/** Not finished for good. */
export function isOpen(task: Task): boolean {
  return task.done === null;
}

/** Whether it was finished at this moment or since, for good or only for that time. A day stands for its beginning. */
export function isFinishedSince({ done, lastDone }: Task, moment: Moment): boolean {
  return (done !== null && done >= dayOf(moment)) || (lastDone !== null && lastDone >= moment);
}

/**
 * Can be started today: open, not waiting on someone, and not put away.
 * A task the user cannot act on must never be offered, because being shown
 * something you cannot do is its own small failure.
 */
export function isAvailable(task: Task, today: Day): boolean {
  const isPutAway = task.reviewOn !== null && daysBetween(today, task.reviewOn) > 0;
  return isOpen(task) && task.waitingOn === null && !isPutAway;
}

/** Whether nothing is left to do about it that day: it is finished for good, or was finished then or since and is not back yet. */
export function isDoneOn(task: Task, day: Day): boolean {
  return !isOpen(task) || (isFinishedSince(task, day) && !isAvailable(task, day));
}

/**
 * Dreaded: the user said so, or showed it by skipping the task repeatedly.
 * Avoidance is often not admitted, so the deferral count speaks for it.
 */
export function isDreaded(task: Task): boolean {
  return task.flaggedDread || task.deferrals >= DREAD_AFTER_DEFERRALS;
}

/**
 * Dreaded and never started. This is the hardest moment of a task, so it gets
 * the gentlest first step and the extra reward.
 */
export function isUntouchedDread(task: Task): boolean {
  return isDreaded(task) && task.starts === 0;
}

/** How many days the task takes at a realistic pace. Even the smallest task takes one. */
export function daysOfWork(minutes: number): number {
  return Math.max(1, Math.ceil(minutes / FOCUSED_MINUTES_PER_DAY));
}

/**
 * What the due date and the person's rating come to together. While the date is far off the rating
 * decides, up or down: holding a task back is the person's to say. Once the date is close the
 * higher of the two counts, so a low rating given weeks ago can never hide it.
 */
function pressureBeforeDread(task: Task, today: Day): number {
  const rated = task.urgency === null ? null : pressureOfRating(task.urgency);
  if (task.due === null) return rated ?? PRESSURE_WITHOUT_DUE_DATE;

  const slack = daysBetween(today, task.due) - daysOfWork(workMinutes(task));
  const band = SLACK_BANDS.find((candidate) => slack <= candidate.slackUpTo);
  if (band === undefined) return rated ?? PRESSURE_WITH_SLACK_TO_SPARE;
  return Math.max(band.pressure, rated ?? 0);
}

/**
 * How pressing a task is today, from 2 to 105.
 * Dreaded tasks get a small boost so that avoided tasks surface instead of
 * sinking below everything that feels easier.
 */
export function pressure(task: Task, today: Day): number {
  const base = pressureBeforeDread(task, today);
  return isDreaded(task) ? base + DREAD_BOOST : base;
}

/** Earlier due date first; a task without a due date goes after every task with one. */
function compareDue(a: Task, b: Task): number {
  if (a.due === null && b.due === null) return 0;
  if (a.due === null) return 1;
  if (b.due === null) return -1;
  return daysBetween(b.due, a.due);
}

/** One that comes back waits since the day it came back, or a chore would stand before every newer task for ever. */
function waitsSince({ created, comesBack, lastDone, reviewOn }: Task): Day {
  return comesBack === null || lastDone === null ? created : (reviewOn ?? dayOf(lastDone));
}

/** Older tasks first, so nothing waits forever behind newer arrivals. */
function compareAge(a: Task, b: Task): number {
  return daysBetween(waitsSince(b), waitsSince(a));
}

/**
 * The available tasks, most pressing first.
 * Ties go to the earlier due date, then the older task, then the title, so the
 * same tasks always come out in the same order and the day's run does not
 * reshuffle between two looks at it. It also settles a list where everything
 * is rated 9: then the dates and the age of the tasks decide, as without ratings.
 */
export function rankTasks(tasks: readonly Task[], today: Day): Task[] {
  return tasks
    .filter((task) => isAvailable(task, today))
    .sort(
      (a, b) =>
        pressure(b, today) - pressure(a, today) ||
        compareDue(a, b) ||
        compareAge(a, b) ||
        a.title.localeCompare(b.title),
    );
}
