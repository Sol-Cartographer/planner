import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Appointment, Block } from '../../src/core/types.ts';
import type { MemoryStore } from '../../src/store/memory.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY } from '../helpers.ts';
import { OPENED_TODAY, PACKING, QUICK, StubbornStore, URGENT, noteOf, openSession, runIds } from './sessions.ts';

type Act = (session: FocusSession) => Promise<unknown> | void;

const LUNCH: Appointment = { day: TODAY, time: '13:00', title: 'Lunch with Sam', minutes: 60 };
const block = (taskId: string, time: string): Block => ({ day: TODAY, time, minutes: 30, taskId });
/** One went by untouched and one is ahead, so the day can be laid out again. */
const BLOCKS = [block('quick', '09:00'), block('urgent', '15:00')];

const SEED = { tasks: [PACKING, URGENT, QUICK], blocks: BLOCKS, appointments: [LUNCH], progress: OPENED_TODAY };

const everything = async (store: MemoryStore) => ({
  tasks: await store.loadTasks(),
  blocks: (await store.loadBlocks(TODAY, TODAY)).sort((a, b) => a.time.localeCompare(b.time)),
  appointments: await store.loadAppointments(TODAY, TODAY),
});

const kinds: { what: string; line: string; take: Act; untrueOnce: [string, Act] }[] = [
  {
    what: 'a mini task',
    line: '“Fold the shirts” is off the list',
    take: (session) => session.minis.remove('packing', 1),
    untrueOnce: ['it is written on the list again', (session) => session.minis.add('packing', ['Fold the shirts'])],
  },
  {
    what: 'a block',
    line: '“Urgent” is off the plan',
    take: (session) => session.day.removeBlock(block('urgent', '15:00')),
    untrueOnce: ['its task is planned again', (session) => session.day.plan('urgent', { day: TODAY, time: '16:00', minutes: 30 })],
  },
  {
    what: 'an appointment',
    line: '“Lunch with Sam” is off the day',
    take: (session) => session.day.removeAppointment(LUNCH),
    untrueOnce: ['it is added again', (session) => session.day.addAppointment(LUNCH)],
  },
  {
    what: 'a task let go',
    line: '“Quick” is in the trash',
    take: (session) => session.letGo('quick'),
    untrueOnce: ['there is a note of that name again', (session) => session.capture('quick').then(() => session.noteChanged('quick'))],
  },
  {
    what: 'a day laid out again',
    line: 'The day is laid out again from now',
    take: (session) => session.day.planAgain(),
    untrueOnce: ['the day is changed since', (session) => session.day.plan('packing', { day: TODAY, time: '17:00', minutes: 15 })],
  },
];

for (const { what, line, take, untrueOnce } of kinds) {
  describe(`${what} that was taken away`, () => {
    it('can be put back, once, and then all is as it was', async () => {
      const { session, store } = await openSession(SEED);
      const before = await everything(store);
      await take(session);
      assert.equal(session.getState().undoLine, line);
      assert.notDeepEqual(await everything(store), before);

      await session.undo();
      assert.equal(session.getState().undoLine, null);
      assert.deepEqual(await everything(store), before);
      await session.undo();
      assert.deepEqual(await everything(store), before);
    });

    it('is still offered when it could not be put back just now', async () => {
      const store = new StubbornStore(SEED);
      const { session } = await openSession({ store });
      const before = await everything(store);
      await take(session);
      store.refusing = true;
      await session.undo();
      assert.equal(session.getState().undoLine, line);
      store.refusing = false;
      await session.undo();
      assert.deepEqual(await everything(store), before);
    });

    it('is offered as nothing when it could not be taken away', async () => {
      const store = new StubbornStore(SEED);
      const { session } = await openSession({ store });
      store.refusing = true;
      await take(session);
      assert.equal(session.getState().undoLine, null);
    });

    const ends: [string, Act][] = [
      ['another mode is shown', (session) => session.setMode('full')],
      ['the planner is opened afresh', (session) => session.open()],
      ['a timer is started', (session) => session.start()],
      untrueOnce,
    ];
    for (const [end, act] of ends) {
      it(`is not offered any more once ${end}`, async () => {
        const { session, store } = await openSession(SEED);
        await take(session);
        await act(session);
        assert.equal(session.getState().undoLine, null);
        const left = await everything(store);
        await session.undo();
        assert.deepEqual(await everything(store), left);
      });
    }

    it('is still offered after things that have nothing to do with it', async () => {
      const { session } = await openSession(SEED);
      await take(session);
      await session.expect(8);
      session.openSheet('look');
      session.closeSheet();
      session.day.show('2026-12-16');
      assert.equal(session.getState().undoLine, line);
    });
  });
}

describe('two things taken away', () => {
  it('leave only the last to be put back', async () => {
    const { session, store } = await openSession(SEED);
    await session.minis.remove('packing', 1);
    await session.day.removeAppointment(LUNCH);
    await session.undo();
    await session.undo();
    assert.equal((await noteOf(store, 'packing')).miniTasks.length, 2);
    assert.deepEqual(await store.loadAppointments(TODAY, TODAY), [LUNCH]);
  });

  it('do not mind a “Not today”, which has an Undo of its own', async () => {
    const { session } = await openSession(SEED);
    const run = runIds(session);
    await session.minis.remove('packing', 1);
    await session.notToday();
    await session.undoNotToday();
    assert.deepEqual(runIds(session), run);
    assert.notEqual(session.getState().undoLine, null);
  });
});
