/** What a tap on a ping does, or on a key of it. It may have come with the app closed, a good while before the page can act on it. */

import { toDay } from '../core/dates.ts';
import { againAt } from '../core/pings.ts';
import type { Ping } from '../core/pings.ts';
import { isDoneOn } from '../core/rank.ts';
import type { Day } from '../core/types.ts';
import type { FocusSession } from '../ui/session.ts';
import type { Press } from './phone.ts';

/** Someone who pressed Start longer ago than this is no longer waiting for the timer. */
const STILL_WAITING_MS = 10 * 60 * 1000;

/**
 * One after the other as they were pressed, because one can be about what the one before it did. So one that cannot be
 * saved just now keeps back those after it. After each that is dealt with comes `done`.
 */
export async function workOff(presses: readonly Press[], session: FocusSession, now: Date, done: () => Promise<void>): Promise<void> {
  for (const press of presses) {
    if (!(await actOn(press, session, now))) return;
    await done();
  }
}

/** False when it could not be saved just now. */
async function actOn({ ping, key, at }: Press, session: FocusSession, now: Date): Promise<boolean> {
  const task = session.getState().tasks.find(({ id }) => id === ping.taskId);
  if (!task || isDoneOn(task, ping.day)) return true;
  const pressedAt = new Date(at);
  const isStillWaiting = now.getTime() - pressedAt.getTime() <= STILL_WAITING_MS;
  if (key === 'later') return moveToLater(session, ping, pressedAt);
  if (key === 'notToday') return putAway(session, task.id, toDay(pressedAt));
  bringUp(session, task.id, key === 'start' && isStillWaiting);
  return true;
}

function bringUp(session: FocusSession, id: string, isStarting: boolean): void {
  // Nothing pulls a timer, its win or its question out from under the person.
  if (!session.canShowCard(id)) return;
  if (isStarting) session.startCard(id);
  else session.showCard(id);
}

/** The block goes to where its ping comes again. Late in the evening there is no such time, and it stays. */
async function moveToLater(session: FocusSession, ping: Ping, pressedAt: Date): Promise<boolean> {
  const { blocks } = session.getState();
  const block = blocks.find(({ day, time, taskId }) => day === ping.day && time === ping.time && taskId === ping.taskId);
  const again = againAt(pressedAt);
  if (!block || !again) return true;
  const moved = { ...block, ...again };
  // Moving a block tells nobody by itself, and the phone has to hear of its new time.
  if (await session.day.moveBlock(block, moved)) session.day.sayPlanned(moved);
  return !session.couldNotSave;
}

async function putAway(session: FocusSession, id: string, day: Day): Promise<boolean> {
  const isOnScreen = session.card?.task.id === id && day === session.getState().today;
  await (isOnScreen ? session.notToday() : session.postpone(id, day));
  return !session.couldNotSave;
}
