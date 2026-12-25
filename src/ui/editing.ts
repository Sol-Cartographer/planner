/** What the edit sheet offers and hands back, apart from how it is drawn. */

import { isUntouchedDread } from '../core/rank.ts';
import type { TaskEdit } from '../core/tasks.ts';
import type { Task } from '../core/types.ts';

const LENGTHS = [5, 15, 30, 60, 120, 240];

/** The lengths to choose from. One the task has already stands among them, whatever it is. */
export function lengthsFor({ minutes }: Task): number[] {
  if (minutes === null || LENGTHS.includes(minutes)) return LENGTHS;
  return [...LENGTHS, minutes].sort((a, b) => a - b);
}

/** Whether the card shows the task's own first step. With a list it shows the next mini task instead, except for a first look. */
export function showsOwnStep(task: Task): boolean {
  return task.miniTasks.length === 0 || isUntouchedDread(task);
}

export function fieldsOf({ title, step, due, minutes, urgency }: Task): TaskEdit {
  return { title, step, due: due ?? '', minutes, urgency };
}

/** Only the fields that say something else than the task does. */
export function changedFields(task: Task, edit: TaskEdit): Partial<TaskEdit> {
  const before = fieldsOf(task);
  const names = Object.keys(edit) as (keyof TaskEdit)[];
  return Object.fromEntries(names.filter((name) => edit[name] !== before[name]).map((name) => [name, edit[name]]));
}
