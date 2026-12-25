/**
 * The notifications a phone is asked to show by itself, so that they come with the app closed and
 * without a network. All of them are worked out anew whenever the plan changes.
 */

import { appointmentReminders, blockReminders, hardStopReminders, timeIsUp } from './alerts.ts';
import type { Reminder } from './alerts.ts';
import { dailyWords } from './dailyword.ts';
import { minuteAt, toDay } from './dates.ts';
import { MINUTES_PER_DAY, timeOf, upToMark } from './dayplan.ts';
import { plainWords } from './logline.ts';
import type { SavedTimer } from './timer.ts';
import type { Appointment, Block, Day, Task } from './types.ts';

export interface Ping {
  /** Tells this ping from every other. */
  id: string;
  day: Day;
  /** By the clock on the wall: `HH:MM`, or `HH:MM:SS` for the end of a timer. */
  time: string;
  title: string;
  body: string;
  /** The task whose planned time begins, or that is offered. Such a ping has keys (Start, Later, Not today); any other has null, and none. */
  taskId: string | null;
}

/** A phone keeps 64 waiting and drops the rest without a word, so it is handed fewer, the soonest first. The end of a timer comes on top. */
export const MOST_PINGS = 60;

const LATER_MINUTES = 60;

export interface PingInput {
  today: Day;
  minute: number;
  /** The person's own. A connected calendar sends its own reminders. */
  appointments: readonly Appointment[];
  blocks: readonly Block[];
  tasks: readonly Task[];
  hardStop: string;
  /** When the word a day comes; blank for never. */
  dailyWordAt: string;
  /** The timer that is running, if one is. */
  timer: SavedTimer | null;
}

/** The reminders of one day as pings, without one that would fall before it began: the heads-up for 00:05. */
function toPings(reminders: readonly Reminder[], day: Day, taskId: string | null = null): Ping[] {
  return reminders
    .filter(({ at }) => at >= 0)
    .map(({ at, key, title, body }) => ({ id: key, day, time: timeOf(at), title: plainWords(title), body: plainWords(body), taskId }));
}

/** The ring at the end of a timer. It is none of `pingsAhead`, because it comes and goes with its timer, whatever is known of the plan. */
export function timerPing(timer: SavedTimer, tasks: readonly Task[]): Ping {
  const end = new Date(timer.endsAt);
  const time = `${timeOf(minuteAt(end))}:${String(end.getSeconds()).padStart(2, '0')}`;
  const { title, body } = timeIsUp(tasks.find((task) => task.id === timer.task)?.title ?? 'Focus');
  return { id: timer.session, day: toDay(end), time, title, body: plainWords(body), taskId: null };
}

/** When a ping comes again after Later was pressed; null when that would be tomorrow. The phone reckons the same by itself (`src/app/phone.ts`). */
export function againAt(pressedAt: Date): Pick<Ping, 'day' | 'time'> | null {
  const minute = upToMark(minuteAt(pressedAt) + LATER_MINUTES);
  return minute < MINUTES_PER_DAY ? { day: toDay(pressedAt), time: timeOf(minute) } : null;
}

/** The moment of a ping, written so that a later one sorts later. */
function moment({ day, time }: Pick<Ping, 'day' | 'time'>): string {
  return `${day} ${time}`;
}

/**
 * Every ping of the plan still to come, the soonest first. The hard stop has one for today only: said
 * every evening to someone who has not looked in for a week, it would be counting the days.
 */
export function pingsAhead({ today, minute, appointments, blocks, tasks, hardStop, dailyWordAt, timer }: PingInput): Ping[] {
  const now = moment({ day: today, time: timeOf(minute) });
  const timerEnd = timer && moment(timerPing(timer, tasks));
  // Someone already at work on a task is not told that it is time for it.
  const isAtWorkOn = (ping: Ping) => timerEnd !== null && ping.taskId === timer?.task && moment(ping) <= timerEnd;

  const planned = [
    ...appointments.flatMap((appointment) => toPings(appointmentReminders(appointment), appointment.day)),
    ...blocks.flatMap((block) => toPings(blockReminders(block, tasks), block.day, block.taskId)),
  ];
  // A day on which something planned rings has its cue already.
  const words = dailyWords(dailyWordAt, tasks, today).filter(({ day }) => planned.every((ping) => ping.day !== day));

  return [
    ...planned,
    ...toPings(hardStopReminders(hardStop, today), today),
    ...words.flatMap((word) => toPings([word], word.day, word.taskId)),
  ]
    .filter((ping) => moment(ping) > now && !isAtWorkOn(ping))
    .sort((a, b) => moment(a).localeCompare(moment(b)))
    .slice(0, MOST_PINGS);
}
