/**
 * Which tasks can be worked on today, and in what order.
 *
 * The order is decided by slack: the days left before the due date, minus the
 * days the work itself will take. A long task due next week can be more urgent
 * than a short one due in three days.
 */

import { daysBetween } from './dates.ts';
import type { Day, Task } from './types.ts';

/** A task skipped this many times is treated as dreaded even if the user never said so. */
export const DREAD_AFTER_DEFERRALS = 2;

/** How much real, focused work is assumed to fit in one day. Deliberately modest. */
export const FOCUSED_MINUTES_PER_DAY = 90;

const URGENCY_WITHOUT_DUE_DATE = 10;
const URGENCY_WITH_SLACK_TO_SPARE = 20;
const DREAD_BOOST = 5;

/** Urgency by days of slack, tightest first. A task takes the first band its slack fits. */
const SLACK_BANDS = [
  { slackUpTo: 0, urgency: 100 },
  { slackUpTo: 1, urgency: 80 },
  { slackUpTo: 3, urgency: 60 },
  { slackUpTo: 7, urgency: 40 },
];

/** Not finished yet. */
export function isOpen(task: Task): boolean {
  return task.done === null;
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

function urgencyFromSlack(slack: number): number {
  const band = SLACK_BANDS.find((candidate) => slack <= candidate.slackUpTo);
  return band === undefined ? URGENCY_WITH_SLACK_TO_SPARE : band.urgency;
}

/**
 * How pressing a task is today, from 10 to 105.
 * Slack is the days until the due date minus the days of work; none left is the
 * top score. Dreaded tasks get a small boost so that avoided tasks surface
 * instead of sinking below everything that feels easier.
 */
export function urgency(task: Task, today: Day): number {
  const base =
    task.due === null
      ? URGENCY_WITHOUT_DUE_DATE
      : urgencyFromSlack(daysBetween(today, task.due) - daysOfWork(task.minutes));
  return isDreaded(task) ? base + DREAD_BOOST : base;
}

/** Earlier due date first; a task without a due date goes after every task with one. */
function compareDue(a: Task, b: Task): number {
  if (a.due === null && b.due === null) return 0;
  if (a.due === null) return 1;
  if (b.due === null) return -1;
  return daysBetween(b.due, a.due);
}

/** Older tasks first, so nothing waits forever behind newer arrivals. */
function compareCreated(a: Task, b: Task): number {
  return daysBetween(b.created, a.created);
}

/**
 * The available tasks, most urgent first.
 * Ties go to the earlier due date, then the older task, then the title, so the
 * same tasks always come out in the same order and the day's run does not
 * reshuffle between two looks at it.
 */
export function rankTasks(tasks: readonly Task[], today: Day): Task[] {
  return tasks
    .filter((task) => isAvailable(task, today))
    .sort(
      (a, b) =>
        urgency(b, today) - urgency(a, today) ||
        compareDue(a, b) ||
        compareCreated(a, b) ||
        a.title.localeCompare(b.title),
    );
}
