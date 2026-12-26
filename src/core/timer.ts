/**
 * The timer on a card, measured against real time.
 *
 * The work usually happens in another app, and on a phone Obsidian is paused
 * or closed meanwhile. So a timer is not a count of ticks: it is a start and an
 * end instant, kept where a reopened planner or the other device can read them.
 * Everything here is pure; the moment "now" is always passed in.
 */

import { toDay, toMoment } from './dates.ts';
import { isFinishedSince, isOpen } from './rank.ts';
import type { Reward, Task } from './types.ts';

/** What began the timer: the Start key on a waiting card, or "Keep going" on the win screen. */
export type TimerKind = 'start' | 'keep-going';

/**
 * How long after its end a timer still counts as having been seen to zero. Found later than this,
 * nobody was watching, and the person is asked whether they got to it instead of being told they did.
 */
export const STALE_TIMER_MS = 10 * 60 * 1000;

/** Up to this many minutes after the start, the question says how long ago the start was; after it, only "earlier". */
export const ASKED_ELAPSED_LIMIT_MINUTES = 90;

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;

/** A running timer as it is kept in the store. Instants are ISO strings, so the note reads the same on every device. */
export interface SavedTimer {
  /** Names this one run of the timer, so its reward can be told apart from any other and is paid once. */
  session: string;
  /** The id of the task the timer is on. */
  task: string;
  /** The step it was started on, in the words of the card; null in a note from an older version. */
  step: string | null;
  kind: TimerKind;
  startedAt: string;
  endsAt: string;
  /** The planned length, in seconds. */
  seconds: number;
  /** What is paid if the timer ends in a win; null when this start earns nothing. */
  reward: Reward | null;
}

/** The record of a timer begun at `start`. The session id is the start instant, the kind and the task, which no two timers share. */
export function newSavedTimer(
  task: string,
  kind: TimerKind,
  start: Date,
  seconds: number,
  reward: Reward | null,
  step: string | null = null,
): SavedTimer {
  const startedAt = start.toISOString();
  return {
    session: `${startedAt} ${kind} ${task}`,
    task,
    step,
    kind,
    startedAt,
    endsAt: new Date(start.getTime() + seconds * MS_PER_SECOND).toISOString(),
    seconds,
    reward,
  };
}

/** Whether the task of this timer is still to be done: it is open, and was not finished for this time since the timer began. */
export function isStillToDo(task: Task, { startedAt }: SavedTimer): boolean {
  return isOpen(task) && !isFinishedSince(task, toMoment(new Date(startedAt)));
}

/** Whole seconds until the timer ends, counted up so the last second is shown as 1; never below zero. */
export function secondsLeft(timer: SavedTimer, now: Date): number {
  return Math.max(0, Math.ceil((Date.parse(timer.endsAt) - now.getTime()) / MS_PER_SECOND));
}

/**
 * Where a timer stands at a moment: still `running`, `ended` just now (seen to zero, which is a win),
 * or `unattended` (it ended longer ago than the grace allows, so the person is asked).
 */
export type TimerStanding = 'running' | 'ended' | 'unattended';

export function timerStanding(timer: SavedTimer, now: Date): TimerStanding {
  const sinceEnd = now.getTime() - Date.parse(timer.endsAt);
  if (sinceEnd < 0) return 'running';
  return sinceEnd > STALE_TIMER_MS ? 'unattended' : 'ended';
}

/**
 * The line beside "Did you get to it?". Close to the start it says how long ago that was, which helps
 * the person place it. After ninety minutes, or on another day, the number would only measure the
 * absence, so it says "earlier" and nothing more.
 */
export function askedLine(timer: SavedTimer, now: Date): string {
  const start = new Date(timer.startedAt);
  const minutes = Math.floor((now.getTime() - start.getTime()) / MS_PER_MINUTE);
  const sameDay = toDay(start) === toDay(now);
  if (!sameDay || minutes >= ASKED_ELAPSED_LIMIT_MINUTES || minutes < 0) return 'You started this earlier.';
  return minutes <= 1 ? 'You started this a minute ago.' : `You started this ${minutes} minutes ago.`;
}
