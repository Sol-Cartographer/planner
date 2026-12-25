/** Short ways to say a time, a block and an appointment, for the tests of the day. */

import assert from 'node:assert/strict';

import { minuteOfDay } from '../../src/core/alerts.ts';
import { endMinute, timeOf } from '../../src/core/dayplan.ts';
import type { PlanItem, Stretch } from '../../src/core/dayplan.ts';
import type { Appointment, Block, Task } from '../../src/core/types.ts';
import { TODAY, makeTask } from '../helpers.ts';

export const TOMORROW = '2026-12-16';

/** The minute a clock time stands for, so that these tests read as times. */
export function at(time: string): number {
  const minute = minuteOfDay(time);
  assert.ok(minute !== null, `${time} is not a time`);
  return minute;
}

export function stretch(start: string, end: string): Stretch {
  return { start: at(start), end: at(end) };
}

export function appointment(time: string, minutes: number | null, title = 'Team call', day = TODAY): Appointment {
  return { day, time, title, minutes };
}

export function block(time: string, minutes: number, taskId = 'task', day = TODAY): Block {
  return { day, time, minutes, taskId };
}

/** Tasks called a, b, c and so on, of these lengths. */
export function tasksOf(...minutes: Array<number | null>): Task[] {
  return minutes.map((length, index) => {
    const id = String.fromCharCode('a'.charCodeAt(0) + index);
    return makeTask({ id, title: id, minutes: length });
  });
}

/** What is to be laid out, as `a 25`. */
export const asked = (items: readonly PlanItem[]) => items.map(({ task, minutes }) => `${task.id} ${minutes}`);

/** Blocks as `09:00-09:25 a`. */
export const laid = (blocks: readonly Block[]) => blocks.map((entry) => `${entry.time}-${timeOf(endMinute(entry))} ${entry.taskId}`);
