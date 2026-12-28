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

interface Dealing {
  now: Date;
  /** Comes after each press that is dealt with. */
  done: () => Promise<void>;
  /** Has a ping ring once more, at the day and time it has. */
  ringAgain: (ping: Ping) => void;
}

/**
 * One after the other as they were pressed, because one can be about what the one before it did. So one that cannot be
 * saved just now keeps back those after it.
 */
export async function workOff(presses: readonly Press[], session: FocusSession, dealing: Dealing): Promise<void> {
  for (const press of presses) {
    if (!(await actOn(press, session, dealing))) return;
    await dealing.done();
  }
}

/** False when it could not be saved just now. */
async function actOn({ ping, key, at }: Press, session: FocusSession, { now, ringAgain }: Dealing): Promise<boolean> {
  const task = session.getState().tasks.find(({ id }) => id === ping.taskId);
  if (!task || isDoneOn(task, ping.day)) return true;
  const pressedAt = new Date(at);
  const isStillWaiting = now.getTime() - pressedAt.getTime() <= STILL_WAITING_MS;
  if (key === 'later') return moveToLater(session, ping, pressedAt, ringAgain);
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

/**
 * The block goes to where its ping comes again. Late in the evening there is no such time, and it stays. The word a day has no
 * block, and only rings again.
 */
async function moveToLater(session: FocusSession, ping: Ping, pressedAt: Date, ringAgain: Dealing['ringAgain']): Promise<boolean> {
  const again = againAt(pressedAt);
  if (!again) return true;
  const { blocks } = session.getState();
  const block = blocks.find(({ day, time, taskId }) => day === ping.day && time === ping.time && taskId === ping.taskId);
  if (!block) {
    ringAgain({ ...ping, ...again });
    return true;
  }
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
