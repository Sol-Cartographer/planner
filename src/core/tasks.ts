/**
 * Creating a task and every change that can be made to one.
 *
 * Each function returns a new task and leaves the one it was given untouched,
 * so a screen can keep showing the old task until the new one is saved.
 */

import { DEFAULT_STEP, suggestStep } from './firststep.ts';
import { addDays, parseDay } from './dates.ts';
import { miniTasksFrom } from './minitasks.ts';
import type { Day, MiniTask, Task, TaskDraft } from './types.ts';

/** The length the rules assume for a task nobody has given one. It is never shown: it is a guess, and not the person's. */
export const DEFAULT_MINUTES = 25;

/** The first step given to a task that came without one. Small enough to always be possible. */
export { DEFAULT_STEP };

/** How long "put away" hides a task before it is shown again. */
export const PUT_AWAY_DAYS = 1;

/** The range of a length: one minute to eight hours. */
export const MIN_MINUTES = 1;
export const MAX_MINUTES = 480;

/** The longest that Start can run: three hours. */
export const MAX_TIMER_MINUTES = 180;

/** The range of everything the person rates: how urgent a task is, how bad it will feel and how it felt. */
export const MIN_RATING = 1;
export const MAX_RATING = 10;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function roundWithin(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

function trimmedOrNull(text: string | null | undefined): string | null {
  const trimmed = (text ?? '').trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * A usable length: a whole number of minutes, brought down to the longest there is, or null when the value is
 * no length, such as a word or 0, which means nobody has said.
 */
export function cleanMinutes(value: unknown, longest = MAX_MINUTES): number | null {
  return isFiniteNumber(value) && value >= MIN_MINUTES ? roundWithin(value, MIN_MINUTES, longest) : null;
}

/** The same for how long Start runs. */
export function cleanTimer(value: unknown): number | null {
  return cleanMinutes(value, MAX_TIMER_MINUTES);
}

/** The length the rules work with: the estimate, or the assumed length while there is none. */
export function workMinutes(task: Pick<Task, 'minutes'>): number {
  return task.minutes ?? DEFAULT_MINUTES;
}

/** A usable rating: a whole number from 1 to 10, or null when the value is not a number. */
export function cleanRating(value: unknown): number | null {
  return isFiniteNumber(value) ? roundWithin(value, MIN_RATING, MAX_RATING) : null;
}

/**
 * A complete task from a draft.
 * Every field is filled and tidied here, in one place, so the rest of the app
 * never meets a half-made task: text is trimmed, the estimate and the rating
 * are brought into range or left open, the mini tasks are put one to a line, a
 * missing step becomes the default one, a nameless task takes its id as title,
 * and a due date that is not a real day is dropped.
 */
export function newTask(draft: TaskDraft, id: string, today: Day): Task {
  return {
    id,
    title: trimmedOrNull(draft.title) ?? id,
    why: trimmedOrNull(draft.why) ?? '',
    step: trimmedOrNull(draft.step) ?? suggestStep(trimmedOrNull(draft.title) ?? id),
    minutes: cleanMinutes(draft.minutes),
    urgency: cleanRating(draft.urgency),
    miniTasks: miniTasksFrom(draft.miniTasks ?? []),
    due: draft.due ? parseDay(draft.due) : null,
    comesBack: null,
    timer: null,
    reviewOn: null,
    waitingOn: trimmedOrNull(draft.waitingOn),
    created: today,
    done: null,
    lastDone: null,
    deferrals: 0,
    lastDeferred: null,
    flaggedDread: false,
    expected: null,
    felt: null,
    starts: 0,
    lastStarted: null,
    pickUp: '',
    source: trimmedOrNull(draft.source),
  };
}

/**
 * Counts one skip of the task.
 * At most one per day: skipping the same card several times in one sitting is
 * a single act of avoidance and must not mark the task as dreaded on its own.
 */
export function deferTask(task: Task, today: Day): Task {
  if (task.lastDeferred === today) return { ...task };
  return { ...task, deferrals: task.deferrals + 1, lastDeferred: today };
}

/**
 * Hides the task until a review day, `days` from today.
 * Putting away is a decision, not a skip, so it does not count as a deferral.
 */
export function putAway(task: Task, today: Day, days: number = PUT_AWAY_DAYS): Task {
  return { ...task, reviewOn: addDays(today, days) };
}

export function startTask(task: Task, today: Day): Task {
  return { ...task, starts: task.starts + 1, lastStarted: today };
}

/**
 * Clears who the task was waiting on.
 * Getting what you waited for makes the task active again; it does not finish it.
 */
export function receiveWaiting(task: Task): Task {
  return { ...task, waitingOn: null };
}

export function rateExpected(task: Task, value: number): Task {
  return { ...task, expected: cleanRating(value) };
}

export function rateFelt(task: Task, value: number): Task {
  return { ...task, felt: cleanRating(value) };
}

/**
 * What a line of the note says after something was `typed` for it. Taken out again, that gives way to what the line said
 * `before`, unless somebody else has written there since it was `saved` last.
 */
function typedOver(line: string, typed: string, saved: string, before: string): string {
  return typed.trim() || (line === saved ? before : line);
}

/** The task with what the win screen asked. A feeling not given leaves what the note says. */
export function withWinAnswers(task: Task, felt: number | null, pickUp: string, saved: string, before: string): Task {
  const rated = felt === null ? task : rateFelt(task, felt);
  return { ...rated, pickUp: typedOver(task.pickUp, pickUp, saved, before) };
}

/** What the edit sheet hands back. Blank text keeps what was there; null means nobody has said. */
export interface TaskEdit {
  title: string;
  step: string;
  /** `YYYY-MM-DD`, or blank for no due date. */
  due: string;
  /** As in `Task`. */
  comesBack: string | null;
  timer: number | null;
  minutes: number | null;
  urgency: number | null;
}

/**
 * The task with only the fields the person changed on the sheet, going by the task it showed them or saved last, so
 * that a field left alone keeps what the note says by now. A blank title or step is as the sheet `opened` with it.
 * The very same task when they changed none.
 */
export function editTask(task: Task, shown: Task, edit: TaskEdit, opened = shown): Task {
  const wanted = {
    title: typedOver(task.title, edit.title, shown.title, opened.title),
    step: typedOver(task.step, edit.step, shown.step, opened.step),
    due: edit.due.trim() === '' ? null : (parseDay(edit.due) ?? shown.due),
    comesBack: edit.comesBack,
    timer: cleanTimer(edit.timer),
    minutes: cleanMinutes(edit.minutes),
    urgency: cleanRating(edit.urgency),
  };
  const changed = (Object.keys(wanted) as (keyof typeof wanted)[]).filter((field) => wanted[field] !== shown[field]);
  if (changed.length === 0) return task;
  return { ...task, ...Object.fromEntries(changed.map((field) => [field, wanted[field]])) };
}

/** Whether two copies of a task say the same in every field. */
export function sameTask(one: Task, other: Task): boolean {
  const list = (minis: readonly MiniTask[]) => JSON.stringify(minis.map(({ text, done, remarks = [] }) => [text, done, remarks]));
  return (Object.keys(one) as (keyof Task)[]).every((field) =>
    field === 'miniTasks' ? list(one.miniTasks) === list(other.miniTasks) : one[field] === other[field],
  );
}
