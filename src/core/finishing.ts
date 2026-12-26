/**
 * Finishing a task, and taking that back.
 *
 * In a note `done` means finished for good. A task that comes back is finished only for this time: `done` stays empty, and
 * it is put away until the next time, when it is as new.
 */

import { dateBefore, nextTime } from './comingback.ts';
import { clockTimeOf } from './dates.ts';
import { findMiniTask, tickMiniTask } from './minitasks.ts';
import { isAvailable, isFinishedSince, isOpen } from './rank.ts';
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

/** Takes a change of the task back. What it made different is as it was `before`, unless somebody has changed that again since. */
export function undoChange(task: Task, before: Task, after: Task): Task {
  const fields = (Object.keys(before) as (keyof Task)[]).filter((field) => task[field] === after[field]);
  const undone: Task = { ...task, ...Object.fromEntries(fields.map((field) => [field, before[field]])), miniTasks: task.miniTasks };
  return before.miniTasks.reduce((now, { text, done }, index) => {
    const lostItsTick = done && !after.miniTasks[index]?.done;
    const place = lostItsTick ? findMiniTask(now, text, index) : null;
    return place === null ? now : tickMiniTask(now, place, true);
  }, undone);
}

/**
 * A task that was finished today, open again and here. When its finish is `known`, all is as it was before that. A note alone
 * does not say how that was: then a date that moved on goes back a step, or the next finish would pass one over. The very
 * same task when it was opened again elsewhere.
 */
export function openAgain(task: Task, today: Day, known?: { before: Task; after: Task }): Task {
  if (!isFinishedSince(task, today)) return task;
  if (known) return undoChange(task, known.before, known.after);
  return { ...task, done: null, lastDone: null, reviewOn: null, due: isOpen(task) ? dateBefore(task) : task.due };
}

/** Something that was finished today. */
export interface DoneLine {
  task: Task;
  /** `HH:MM`, or empty when nobody wrote it down. */
  time: string;
}

/** What was finished today, in the order it was done, and what has no time after that. */
export function doneToday(tasks: readonly Task[], today: Day): DoneLine[] {
  const timeIn = ({ lastDone }: Task) => (lastDone !== null && lastDone >= today ? clockTimeOf(lastDone) : '');
  const lines = tasks.filter((task) => isFinishedSince(task, today)).map((task) => ({ task, time: timeIn(task) }));
  // By the moment and not by the time, because 00:30 comes last for somebody who is still at work past midnight.
  const timed = lines.filter(({ time }) => time !== '').sort((a, b) => (a.task.lastDone ?? '').localeCompare(b.task.lastDone ?? ''));
  return [...timed, ...lines.filter(({ time }) => time === '')];
}
