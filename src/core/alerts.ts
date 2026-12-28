import { stepLine } from './minitasks.ts';
import { isAvailable } from './rank.ts';
import { toCard } from './run.ts';
import type { Appointment, Block, Day, Task } from './types.ts';

/**
 * What Focus reminds of, in what words, and which of it is due right now.
 *
 * Obsidian can only remind while it is open, so there this is asked every half minute with the
 * current time. A reminder whose moment passed meanwhile is skipped, never sent late: a late
 * "starting now" is worse than none. A phone is handed the same reminders ahead (`pings.ts`).
 */

export interface Alert {
  /** Identifies this reminder for the day, so it is sent once. */
  key: string;
  title: string;
  body: string;
}

/** An alert, and the minute of its day it is for. */
export interface Reminder extends Alert {
  at: number;
  /** All of it in one line. It stands in a list beforehand (`rings.ts`), so it is true on the day before, too. */
  line: string;
}

/** How long before an appointment the first reminder comes. */
export const HEADS_UP_MINUTES = 10;

/** A reminder may fire in the minute it is due or the one after, to allow for a slow tick. */
const GRACE_MINUTES = 1;

/** Minutes since midnight for `HH:MM`, or null when the text is not a time. */
export function minuteOfDay(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

function isDue(target: number, now: number): boolean {
  return now >= target && now <= target + GRACE_MINUTES;
}

/** A heads-up and a "now"; none for an appointment whose time cannot be read. */
export function appointmentReminders({ day, time, title }: Appointment): Reminder[] {
  const at = minuteOfDay(time);
  if (at === null) return [];
  const id = `${day} ${time} ${title}`;
  return [
    { at: at - HEADS_UP_MINUTES, key: `${id} soon`, title: `In ${HEADS_UP_MINUTES} minutes`, body: title, line: `${title} at ${time}` },
    { at, key: `${id} now`, title: 'Now', body: title, line: title },
  ];
}

export function hardStopReminders(hardStop: string, day: Day): Reminder[] {
  const at = minuteOfDay(hardStop);
  if (at === null) return [];
  return [{ at, key: `${day} hard stop`, title: 'Hard stop', body: 'Nothing more is asked of today.', line: 'Hard stop' }];
}

/**
 * One quiet reminder at the start of a block: what was planned, and the first step as its card would
 * show it, because a small thing to do is easier to answer than a name. None for a task that cannot
 * be worked on that day: finished, gone, put off or waiting on someone. There is no heads-up as for
 * an appointment, since nobody else is waiting.
 */
export function blockReminders({ day, time, taskId }: Block, tasks: readonly Task[]): Reminder[] {
  const at = minuteOfDay(time);
  const task = tasks.find((candidate) => candidate.id === taskId);
  if (at === null || task === undefined || !isAvailable(task, day)) return [];
  const { step } = toCard(task, 'main');
  const words = { title: `Planned for now: ${task.title}`, body: stepLine(step), line: `${task.title}: ${step}` };
  return [{ at, key: `${day} ${time} ${taskId} block`, ...words }];
}

/** What is said when the timer on a task has run to its end. */
export function timeIsUp(title: string): Pick<Reminder, 'title' | 'body' | 'line'> {
  return { title: 'Time is up', body: `${title}. Stopping here counts.`, line: `Time is up: ${title}` };
}

/** The reminders due at `now` (minutes since midnight) that are not in `sent`: for appointments and for the hard stop. */
export function alertsDue(
  appointments: readonly Appointment[],
  hardStop: string,
  day: Day,
  now: number,
  sent: ReadonlySet<string>,
): Alert[] {
  const today = appointments.filter((appointment) => appointment.day === day);
  const reminders = [...today.flatMap(appointmentReminders), ...hardStopReminders(hardStop, day)];
  return reminders.filter(({ at, key }) => isDue(at, now) && !sent.has(key));
}

/** Blocks that start at this minute, or started the minute before, to allow for a slow tick. Usually none, and cheap to ask. */
export function blocksStarting(blocks: readonly Block[], day: Day, now: number): Block[] {
  return blocks.filter((block) => {
    const start = minuteOfDay(block.time);
    return block.day === day && start !== null && isDue(start, now);
  });
}

/** The reminders for blocks that are starting, without those in `sent`. */
export function blockAlerts(starting: readonly Block[], tasks: readonly Task[], sent: ReadonlySet<string>): Alert[] {
  return starting.flatMap((block) => blockReminders(block, tasks)).filter(({ key }) => !sent.has(key));
}
