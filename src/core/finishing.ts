/**
 * Finishing a task.
 *
 * In a note `done` means finished for good. A task that comes back is finished only for this time: `done` stays empty, and
 * it is put away until the next time, when it is as new.
 */

import { nextTime } from './comingback.ts';
import { isAvailable, isOpen } from './rank.ts';
import type { Day, Moment, Task } from './types.ts';

/** What is known when a card is finished. */
export interface Finish {
  /** The day it counts for, which is still yesterday for somebody at work past midnight. */
  today: Day;
  moment: Moment;
  /** When the task had last been done as its card was made. */
  knownDone: Moment | null;
  /** Where it was left off the last time, as the card said it. */
  leftOff: string;
}

/** Whether the task was finished on another device, or in its note, since its card was made. */
export function wasFinishedElsewhere(task: Task, { today, knownDone }: Finish): boolean {
  const isLater = task.lastDone !== null && task.lastDone > (knownDone ?? '');
  return !isOpen(task) || (isLater && !isAvailable(task, today));
}

/** The very same task when it was finished elsewhere, or its date would move on twice. */
export function finishTask(task: Task, finish: Finish): Task {
  if (wasFinishedElsewhere(task, finish)) return task;
  const { today, moment, leftOff } = finish;
  const next = nextTime(task, today);
  if (next === null) return { ...task, done: today, lastDone: moment };
  return {
    ...task,
    ...next,
    lastDone: moment,
    miniTasks: task.miniTasks.map((mini) => ({ ...mini, done: false })),
    // Any other line was typed just now, for the next time.
    pickUp: task.pickUp === leftOff ? '' : task.pickUp,
    deferrals: 0,
    lastDeferred: null,
    expected: null,
    starts: 0,
  };
}
