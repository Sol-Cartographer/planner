/** Sessions of someone who has their phone ring while Obsidian is closed, and what a shortcut would find there. */

import type { Ring } from '../../src/core/rings.ts';
import type { Appointment, Block } from '../../src/core/types.ts';
import { DEFAULT_SETTINGS } from '../../src/settings.ts';
import type { RingSettings, Settings } from '../../src/settings.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import { RingList } from '../../src/ui/ringlist.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { OPENED_TODAY, openSession, settle } from './sessions.ts';
import type { SessionOptions } from './sessions.ts';

export const LETTER = makeTask({ id: 'letter', title: 'Write the letter', step: 'Open the folder' });
export const LETTER_BLOCK: Block = { day: TODAY, time: '14:00', minutes: 45, taskId: 'letter' };
export const DENTIST: Appointment = { day: TODAY, time: '15:00', title: 'Dentist', minutes: null };

/** An afternoon with a block and an appointment, and the store that holds it. */
export const PLANNED = { tasks: [LETTER], blocks: [LETTER_BLOCK], appointments: [DENTIST] };
export const PLANNER = { progress: OPENED_TODAY, ...PLANNED };

/** What has to ring that afternoon. */
export const LETTER_RINGS = '14:00 Write the letter: Open the folder';
export const DENTIST_RINGS = ['14:50 Dentist at 15:00', '15:00 Dentist'];
export const HARD_STOP = '17:30 Hard stop';
export const ALL = [LETTER_RINGS, ...DENTIST_RINGS, HARD_STOP];

export const HOUR = 60 * 60;

interface RingOptions extends Omit<SessionOptions, 'rings'> {
  set?: Partial<RingSettings>;
  isComputer?: boolean;
}

/** A session on a phone at noon, with everything on its list that has to be there. No word a day comes unless a test sets one. */
export async function openWithRings({ set, isComputer = false, ...options }: RingOptions = {}) {
  const store = options.store ?? new MemoryStore({ progress: OPENED_TODAY, ...options });
  const settings: Settings = { ...DEFAULT_SETTINGS, rings: { on: true, alarm: true, dailyWordAt: '', ...set } };
  const phone = { isSeen: true, runs: 0 };
  let list!: RingList;
  const opened = await openSession({
    ...options,
    store,
    rings: (session, now) => {
      list = new RingList({
        store,
        now,
        settings: () => settings,
        state: () => session().getState(),
        isSeen: () => phone.isSeen,
        timer: () => session().running,
        runShortcut: isComputer ? null : () => (phone.runs += 1),
      });
      return list;
    },
  });
  await settle();
  const { session, clock } = opened;
  return {
    ...opened,
    store,
    settings,
    phone,
    list,
    isUnset: () => session.getState().ringsUnset,
    /** Lets so many seconds go by, with what Obsidian does every half minute. */
    pass: async (seconds: number) => {
      clock.advance(seconds);
      await session.beat();
      await settle();
    },
    /** Away from Obsidian for so many seconds, while the shortcut sets the list or does not. */
    leaveFor: async (seconds: number, isSet: boolean) => {
      list.leave();
      if (isSet) store.rings = { ...store.rings, receipt: store.rings.list };
      clock.advance(seconds);
      list.comeBack();
      await settle();
    },
  };
}

export const ringsOf = (store: MemoryStore): Ring[] => (JSON.parse(store.rings.list ?? '{"rings":[]}') as { rings: Ring[] }).rings;

/** What is on the list, as `14:00 Dentist`, with the day before it when that is another. */
export const ringing = (store: MemoryStore) => ringsOf(store).map(({ when, title }) => `${when.replace(`${TODAY} `, '')} ${title}`);
