/** The keys of the card and of its page as commands, so that each can have a hotkey. */

import type { FocusSession } from '../ui/session.ts';

export interface CardCommand {
  id: string;
  name: string;
  /** Whether it can do something to the card as it is now. */
  can(session: FocusSession): boolean;
  /** `wasRunning` is whether a timer ran when it was pressed. By now an earlier press may have started one. */
  run(session: FocusSession, wasRunning: boolean): unknown;
}

function isWaiting(session: FocusSession): boolean {
  return session.card !== null && session.getState().phase === 'card';
}

function isRunning(session: FocusSession): boolean {
  return session.card !== null && session.getState().phase === 'running';
}

export const CARD_COMMANDS: readonly CardCommand[] = [
  {
    // Of two commands with the same hotkey Obsidian runs only the first, so one key for both has to be one command.
    id: 'start',
    name: 'Start, or I did it',
    can: (session) => isWaiting(session) || isRunning(session),
    run: (session, wasRunning) => (wasRunning ? session.didIt() : session.start()),
  },
  { id: 'already-done', name: 'Already done', can: isWaiting, run: (session) => session.alreadyDone() },
  { id: 'not-today', name: 'Not today', can: isWaiting, run: (session) => session.notToday() },
  {
    id: 'stuck',
    name: "I'm stuck",
    can: (session) => isWaiting(session) || isRunning(session),
    run: (session) => session.openSheet('stuck'),
  },
  {
    id: 'another',
    name: 'Another',
    can: (session) => (isWaiting(session) || isRunning(session)) && session.canSwitch,
    run: (session) => session.another(),
  },
  {
    id: 'break-up',
    name: 'Break it up',
    can: (session) => (isWaiting(session) || isRunning(session)) && session.getState().look.parts.minis,
    run: (session) => session.card && session.openAbout('minis', session.card.task.id),
  },
  { id: 'done-today', name: 'Done today', can: (session) => session.doneToday.length > 0, run: (session) => session.openSheet('done') },
];
