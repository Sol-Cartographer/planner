/**
 * The mini tasks inside a task: how far along the list is, what comes next on it, and every change
 * that can be made to it.
 *
 * A list is worked one line at a time. The card shows only the next line, because a whole list at
 * once is the thing that makes a task feel too big to begin.
 *
 * Each change returns a new task and leaves the one it was given untouched. A place that is not in
 * the list gives the same task back, since a list on screen can be a moment older than the task.
 */

import { lineParts } from './capture.ts';
import type { MiniTask, Task } from './types.ts';

/** The step once every mini task is ticked. Whether that finishes the task is for the person to say. */
export const LIST_DONE_STEP = 'Everything on the list is ticked. Look it over, then call it done.';

const STEP_LABEL = 'First: ';
const WHITESPACE_RUN = /\s+/g;

/** The words of a mini task on one line, however they were typed or spaced. */
export function cleanWords(text: string): string {
  return text.replace(WHITESPACE_RUN, ' ').trim();
}

/**
 * The mini tasks in some typed or pasted text, one for every line that says something. A line that
 * brings its own bullet or checkbox loses it, and one that was ticked already comes in as done.
 */
export function miniTasksFrom(texts: readonly string[]): MiniTask[] {
  return texts
    .flatMap((text) => text.split('\n'))
    .map(lineParts)
    .filter(({ words }) => words !== '')
    .map(({ words, ticked }) => ({ text: cleanWords(words), done: ticked === true }));
}

/** The first mini task not ticked yet, with its place in the list; null when there is none left or none at all. */
export function nextMiniTask(task: Task): { index: number; text: string } | null {
  const index = task.miniTasks.findIndex((mini) => !mini.done);
  const next = task.miniTasks[index];
  return next === undefined ? null : { index, text: next.text };
}

/**
 * Where the mini task is now that had these words at this place on an older list: still there, or
 * else the nearest with the same words, the later of two, since lists are added to more than they
 * are taken from. Null when no line has these words any more.
 */
export function findMiniTask(task: Task, words: string, index: number): number | null {
  let nearest: number | null = null;
  task.miniTasks.forEach(({ text }, place) => {
    if (text !== words) return;
    if (nearest === null || Math.abs(place - index) <= Math.abs(nearest - index)) nearest = place;
  });
  return nearest;
}

/** Whether there is a list and all of it is ticked. */
export function isListDone(task: Task): boolean {
  return task.miniTasks.length > 0 && nextMiniTask(task) === null;
}

/** How far along the list is; null for a task without mini tasks. */
export function miniProgress(task: Task): { done: number; total: number } | null {
  const total = task.miniTasks.length;
  return total === 0 ? null : { done: task.miniTasks.filter((mini) => mini.done).length, total };
}

/** The step a card shows for this task: the next mini task, or the task's own first step when it has none. */
export function stepFor(task: Task): { step: string; miniIndex: number | null } {
  if (task.miniTasks.length === 0) return { step: task.step, miniIndex: null };
  const next = nextMiniTask(task);
  return next === null ? { step: LIST_DONE_STEP, miniIndex: null } : { step: next.text, miniIndex: next.index };
}

/**
 * A step worded for a line of its own, away from the card that says what it is: "First: Open the
 * form." What is said of a finished list is not a first step, so it stands without the label.
 */
export function stepLine(step: string): string {
  return step === LIST_DONE_STEP ? step : `${STEP_LABEL}${step}`;
}

/** The task with these added at the end of its list. Blank ones are dropped, and text with several lines becomes several mini tasks. */
export function addMiniTasks(task: Task, texts: readonly string[]): Task {
  const added = miniTasksFrom(texts);
  return added.length === 0 ? task : { ...task, miniTasks: [...task.miniTasks, ...added] };
}

function withMiniTask(task: Task, index: number, mini: MiniTask): Task {
  return { ...task, miniTasks: task.miniTasks.map((current, place) => (place === index ? mini : current)) };
}

/** Ticks a mini task, or takes the tick off again. */
export function tickMiniTask(task: Task, index: number, done: boolean): Task {
  const mini = task.miniTasks[index];
  return mini === undefined ? task : withMiniTask(task, index, { ...mini, done });
}

/**
 * The words of a mini task after this was typed over them. Blank ones leave it as it `was`, and so do the same
 * ones: one written in the note as "1. Open the form" keeps its number until it is really changed.
 */
export function wordsTyped(text: string, was: string): string {
  const words = cleanWords(lineParts(text).words);
  return words === '' || cleanWords(text) === was ? was : words;
}

export function renameMiniTask(task: Task, index: number, words: string): Task {
  const mini = task.miniTasks[index];
  return mini === undefined ? task : withMiniTask(task, index, { ...mini, text: words });
}

export function removeMiniTask(task: Task, index: number): Task {
  if (task.miniTasks[index] === undefined) return task;
  return { ...task, miniTasks: task.miniTasks.filter((_, place) => place !== index) };
}

/** Puts back one that was taken off, at its old place, or last when the list has become shorter. */
export function putBackMiniTask(task: Task, index: number, mini: MiniTask): Task {
  return { ...task, miniTasks: [...task.miniTasks.slice(0, index), mini, ...task.miniTasks.slice(index)] };
}

/** Moves one place up (-1) or down (1); at the end of the list nothing changes. */
export function moveMiniTask(task: Task, index: number, by: -1 | 1): Task {
  const moving = task.miniTasks[index];
  const passed = task.miniTasks[index + by];
  if (moving === undefined || passed === undefined) return task;
  return withMiniTask(withMiniTask(task, index, passed), index + by, moving);
}
