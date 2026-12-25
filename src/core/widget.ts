/**
 * What a phone's Home Screen widget shows, worked out ahead for today and tomorrow so that it stays
 * right while the app is closed. The last entry may be on the screen for days, so it names no time.
 */

import { minuteOfDay } from './alerts.ts';
import { nextAnchor } from './anchor.ts';
import { addDays } from './dates.ts';
import { MINUTES_PER_DAY, endMinute, timeOf } from './dayplan.ts';
import { blocksAsAppointments, currentBlock } from './dayrows.ts';
import { plainWords } from './logline.ts';
import { stepLine } from './minitasks.ts';
import { INVITATION, NOTHING_WAITING } from './next.ts';
import type { NextUp } from './next.ts';
import { toCard } from './run.ts';
import type { Appointment, Block, Day, Task } from './types.ts';

export interface WidgetEntry {
  day: Day;
  /** `HH:MM`. It shows from then until the next entry. */
  time: string;
  /** Over the title; empty when there is nothing to say of it. */
  label: string;
  title: string;
  step: string;
  /** The next thing with a time that day, `Dentist at 15:00`; empty when there is none. */
  ahead: string;
}

export interface WidgetInput {
  today: Day;
  minute: number;
  /** What is next as things stand (`nextUp`). */
  next: NextUp | null;
  /** What is next from tomorrow on, when something that was done today can be back. */
  nextTomorrow: NextUp | null;
  /** Whether a timer is running on it: then it comes before whatever was planned for now. */
  working: boolean;
  /** The person's own. What a connected calendar holds is kept nowhere, so not here either. */
  appointments: readonly Appointment[];
  blocks: readonly Block[];
  tasks: readonly Task[];
}

type Card = Pick<WidgetEntry, 'label' | 'title' | 'step'>;

const PLANNED = 'Planned for now';

function cardOf({ title, step }: NextUp, label = ''): Card {
  return { label, title: plainWords(title), step: step === '' ? '' : stepLine(plainWords(step)) };
}

function inHand(next: NextUp | null): Card {
  return next === null ? { label: '', title: NOTHING_WAITING, step: INVITATION } : cardOf(next);
}

/** The card of the task whose time it is, or else what is in hand. */
function cardAt(day: Day, minute: number, { today, next, nextTomorrow, blocks, tasks }: WidgetInput): Card {
  const planned = currentBlock(blocks, tasks, day, minute);
  const task = tasks.find(({ id }) => id === planned?.taskId);
  if (task !== undefined) return cardOf({ title: task.title, step: toCard(task, 'main').step }, PLANNED);
  return inHand(day === today ? next : nextTomorrow);
}

function aheadAt(day: Day, minute: number, { appointments, blocks, tasks }: WidgetInput): string {
  const anchor = nextAnchor([...appointments, ...blocksAsAppointments(blocks, tasks)], '', day, minute);
  return anchor === null ? '' : `${plainWords(anchor.title)} at ${anchor.time}`;
}

/** The minutes at which there may be something else to show that day: its first one, and wherever something begins or ends. */
function turnsOf(day: Day, { appointments, blocks }: WidgetInput): number[] {
  const timed = [...appointments, ...blocks].filter((entry) => entry.day === day);
  const turns = timed.flatMap((entry) => [minuteOfDay(entry.time) ?? 0, endMinute(entry)]);
  return [...new Set([0, ...turns])].filter((minute) => minute < MINUTES_PER_DAY).sort((a, b) => a - b);
}

export function widgetEntries(input: WidgetInput): WidgetEntry[] {
  const { today, minute, next, nextTomorrow, working } = input;
  const tomorrow = addDays(today, 1);
  const entryAt = (day: Day, at: number, card = cardAt(day, at, input)): WidgetEntry => ({
    day,
    time: timeOf(at),
    ...card,
    ahead: aheadAt(day, at, input),
  });

  return [
    working ? entryAt(today, minute, inHand(next)) : entryAt(today, minute),
    ...turnsOf(today, input).filter((turn) => turn > minute).map((turn) => entryAt(today, turn)),
    ...turnsOf(tomorrow, input).map((turn) => entryAt(tomorrow, turn)),
    { day: addDays(today, 2), time: timeOf(0), ...inHand(nextTomorrow), ahead: '' },
  ];
}
