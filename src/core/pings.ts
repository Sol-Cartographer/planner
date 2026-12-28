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

/** A reminder of the plan that is still to come. */
export interface Coming extends Reminder {
  day: Day;
  /** `HH:MM`. */
  time: string;
  taskId: string | null;
  /** Whether something was planned for then. The hard stop and the word a day come by themselves. */
  isPlanned: boolean;
}

/** The reminders of one day, without one that would fall before it began: the heads-up for 00:05. */
function onDay(reminders: readonly Reminder[], day: Day, isPlanned: boolean, taskId: string | null = null): Coming[] {
  return reminders.filter(({ at }) => at >= 0).map((reminder) => ({ ...reminder, day, time: timeOf(reminder.at), taskId, isPlanned }));
}

/** What is said at the end of a timer. */
export function wordsAtEnd(timer: SavedTimer, tasks: readonly Task[]): ReturnType<typeof timeIsUp> {
  return timeIsUp(tasks.find((task) => task.id === timer.task)?.title ?? 'Focus');
}

/** The ring at the end of a timer. It is none of `pingsAhead`, because it comes and goes with its timer, whatever is known of the plan. */
export function timerPing(timer: SavedTimer, tasks: readonly Task[]): Ping {
  const end = new Date(timer.endsAt);
  const time = `${timeOf(minuteAt(end))}:${String(end.getSeconds()).padStart(2, '0')}`;
  const { title, body } = wordsAtEnd(timer, tasks);
  return { id: timer.session, day: toDay(end), time, title, body: plainWords(body), taskId: null };
}

/** When a ping comes again after Later was pressed; null when that would be tomorrow. The phone reckons the same by itself (`src/app/phone.ts`). */
export function againAt(pressedAt: Date): Pick<Ping, 'day' | 'time'> | null {
  const minute = upToMark(minuteAt(pressedAt) + LATER_MINUTES);
  return minute < MINUTES_PER_DAY ? { day: toDay(pressedAt), time: timeOf(minute) } : null;
}

/** The moment of a ping, written so that a later one sorts later. */
export function moment({ day, time }: Pick<Ping, 'day' | 'time'>): string {
  return `${day} ${time}`;
}

/**
 * Everything of the plan still to come, the soonest first. The hard stop is among it for today only: said
 * every evening to someone who has not looked in for a week, it would be counting the days.
 */
export function comingUp({ today, minute, appointments, blocks, tasks, hardStop, dailyWordAt, timer }: PingInput): Coming[] {
  const now = moment({ day: today, time: timeOf(minute) });
  const timerEnd = timer && moment(timerPing(timer, tasks));
  // Someone already at work on a task is not told that it is time for it.
  const isAtWorkOn = (coming: Coming) => timerEnd !== null && coming.taskId === timer?.task && moment(coming) <= timerEnd;

  const planned = [
    ...appointments.flatMap((appointment) => onDay(appointmentReminders(appointment), appointment.day, true)),
    ...blocks.flatMap((block) => onDay(blockReminders(block, tasks), block.day, true, block.taskId)),
  ];
  // A day on which something planned rings has its cue already.
  const words = dailyWords(dailyWordAt, tasks, today).filter(({ day }) => planned.every((coming) => coming.day !== day));

  return [
    ...planned,
    ...onDay(hardStopReminders(hardStop, today), today, false),
    ...words.flatMap((word) => onDay([word], word.day, false, word.taskId)),
  ]
    .filter((coming) => moment(coming) > now && !isAtWorkOn(coming))
    .sort((a, b) => moment(a).localeCompare(moment(b)))
    .slice(0, MOST_PINGS);
}

/** The same as the pings a phone is handed. */
export function pingsAhead(input: PingInput): Ping[] {
  return comingUp(input).map(({ key, day, time, title, body, taskId }) => {
    return { id: key, day, time, title: plainWords(title), body: plainWords(body), taskId };
  });
}
