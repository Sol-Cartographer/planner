/** The places where what one types is saved meanwhile, on the real screens and with a clock that is moved by hand. */

import { afterEach, beforeEach, mock } from 'node:test';

import type { Block } from '../../src/core/types.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { drawFocus } from './drawn.ts';
import { OPENED_TODAY, PACKING, SlowStore, noteOf, openSession, settle } from './sessions.ts';

export const PAUSE_MS = 400;

/** The field beside the keys for the usual lengths. */
export const OTHER_MINUTES = 'Another number of minutes';

const CALL = makeTask({ id: 'call', title: 'Call mum', minutes: 45, pickUp: 'Page one.' });
export const BLOCK: Block = { day: TODAY, time: '14:00', minutes: 30, taskId: 'call' };

/** One of them: how one gets there, its field, what is typed there bit by bit, and what the notes say of it. */
export interface Place {
  open: (session: FocusSession) => unknown;
  field: string;
  typed: [string, string, string];
  inNotes: (store: SlowStore) => Promise<string | undefined>;
}

export const PENCIL: Place = {
  open: (session) => session.openAbout('edit', 'call'),
  field: 'focus-edit-title',
  typed: ['Call Anna', 'Call Ann', 'Call Ana'],
  inNotes: async (store) => (await noteOf(store, 'call')).title,
};

export const OPEN_MINI: Place = {
  open: (session) => session.openAbout('minis', 'packing'),
  field: 'Its words',
  typed: ['Weigh the big', 'Weigh the big bag', 'Weigh both bags'],
  inNotes: async (store) => (await noteOf(store, 'packing')).miniTasks[2]?.text,
};

export const WIN: Place = {
  open: async (session) => {
    session.startCard('call');
    await session.didIt();
  },
  field: 'focus-pick-up',
  typed: ['Page two', 'Page two, at', 'Page three.'],
  inNotes: async (store) => (await noteOf(store, 'call')).pickUp,
};

export const BLOCK_SHEET: Place = {
  open: (session) => session.day.openBlock(session.day.nextBlock('call') ?? BLOCK),
  field: 'focus-block-time',
  typed: ['15:00', '16:00', '16:30'],
  inNotes: async (store) => (await store.loadBlocks(TODAY, TODAY))[0]?.time,
};

/** The same sheet, where the length of the block is typed. */
export const BLOCK_LENGTH: Place = {
  open: BLOCK_SHEET.open,
  field: OTHER_MINUTES,
  typed: ['4', '40', '400'],
  inNotes: async (store) => String((await store.loadBlocks(TODAY, TODAY))[0]?.minutes),
};

beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }));
afterEach(() => mock.timers.reset());

/** Lets this much time go by, which is as long as it takes until something is saved. */
export async function pause(milliseconds = PAUSE_MS): Promise<void> {
  mock.timers.tick(milliseconds);
  await settle();
}

/** Focus with two tasks, one of them planned, on a store that can be slow. `before` is done before the place is opened. */
export async function openAt({ open, field, inNotes }: Place, before: (session: FocusSession) => unknown = () => undefined) {
  const store = new SlowStore({ tasks: [CALL, PACKING], blocks: [BLOCK], progress: OPENED_TODAY });
  const { session } = await openSession({ store });
  const screen = await drawFocus(session);
  await before(session);
  const reopen = async () => {
    await open(session);
    await settle();
  };
  await reopen();
  if (field === OPEN_MINI.field) await screen.press('Change “Weigh the bag”');
  return {
    session,
    store,
    screen,
    reopen,
    was: await inNotes(store),
    type: (text: string) => screen.type(field, text),
    /** The whole screen is drawn again each time a timer counts on, and for much else. */
    drawAgain: async () => {
      session.setLook(session.getState().look);
      await settle();
    },
    inField: () => screen.field(field).value,
    inNotes: () => inNotes(store),
    close: async () => {
      session.closeSheet();
      await settle();
    },
  };
}
