/** What the edit sheet offers and hands back, apart from how it is drawn. */

import { dayOf, shortDate } from '../core/dates.ts';
import { isUntouchedDread } from '../core/rank.ts';
import type { TaskEdit } from '../core/tasks.ts';
import type { Day, Task } from '../core/types.ts';

const LENGTHS = [5, 15, 30, 60, 120, 240];
/** How often a task can come back by one press. The first is never. */
const RHYTHMS = [null, 'every day', 'every week', 'every 2 weeks', 'every month'];

/** The lengths to choose from. One the task has already stands among them, whatever it is. */
export function lengthsFor({ minutes }: Task): number[] {
  if (minutes === null || LENGTHS.includes(minutes)) return LENGTHS;
  return [...LENGTHS, minutes].sort((a, b) => a - b);
}

/** How often it can come back, with what its note says among them. */
export function rhythmsFor({ comesBack }: Task): Array<string | null> {
  return RHYTHMS.includes(comesBack) ? RHYTHMS : [...RHYTHMS, comesBack];
}

/** The rule for a task that comes back, and when it was done last. That is said here only: on the card it would show how long it was left. */
export function comesBackRule(due: string, lastDone: Task['lastDone'], today: Day): string {
  const rule = due === '' ? 'Counted from the day you finish it.' : 'Its date moves on each time you finish it.';
  if (lastDone === null) return rule;
  const day = dayOf(lastDone);
  return `${rule} Last done ${day === today ? 'today' : `on ${shortDate(day)}`}.`;
}

/** Whether the card shows the task's own first step. With a list it shows the next mini task instead, except for a first look. */
export function showsOwnStep(task: Task): boolean {
  return task.miniTasks.length === 0 || isUntouchedDread(task);
}

export function fieldsOf({ title, step, due, comesBack, minutes, urgency }: Task): TaskEdit {
  return { title, step, due: due ?? '', comesBack, minutes, urgency };
}

/** Only the fields that say something else than the task does. */
export function changedFields(task: Task, edit: TaskEdit): Partial<TaskEdit> {
  const before = fieldsOf(task);
  const names = Object.keys(edit) as (keyof TaskEdit)[];
  return Object.fromEntries(names.filter((name) => edit[name] !== before[name]).map((name) => [name, edit[name]]));
}
