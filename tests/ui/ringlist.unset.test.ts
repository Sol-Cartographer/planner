import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MemoryStore } from '../../src/store/memory.ts';
import { ALL, DENTIST, HARD_STOP, HOUR, PLANNED, PLANNER, openWithRings, ringing } from './rings.ts';
import { TOMORROW, settle } from './sessions.ts';

const LATER = { ...DENTIST, time: '16:30' };

/** Focus over notes with a list from before, which the shortcut has set or not. */
async function openAfter(isSet: boolean, options: { isComputer?: boolean } = {}) {
  const { store: before } = await openWithRings(PLANNED);
  const { list } = before.rings;
  const store = new MemoryStore(PLANNER);
  store.rings = { list, receipt: isSet ? list : null };
  return openWithRings({ store, ...options });
}

describe('whether the shortcut has set the list', () => {
  for (const isSet of [true, false]) {
    it(`is looked up as Focus is opened: it has${isSet ? '' : ' not'}`, async () => {
      assert.equal((await openAfter(isSet)).isUnset(), !isSet);
    });
  }

  it('is looked up at a return, but not within a minute, when it may still be at work', async () => {
    const { session, leaveFor, isUnset } = await openAfter(true);
    await session.day.addAppointment(LATER);
    await leaveFor(60, false);
    assert.equal(isUnset(), false);
    await leaveFor(61, false);
    assert.equal(isUnset(), true);
  });

  it('is looked up at any return once it was found that it has not', async () => {
    const { leaveFor, isUnset } = await openAfter(false);
    await leaveFor(5, true);
    assert.equal(isUnset(), false);
  });

  it('is not asked of what was planned since the return', async () => {
    const { leaveFor, pass, session, isUnset } = await openAfter(true);
    await leaveFor(HOUR, true);
    await session.day.addAppointment(LATER);
    await pass(5 * 60);
    assert.equal(isUnset(), false);
  });

  it('is asked of the list as it was left, also when a timer acts on another day before anything else does', async () => {
    const { clock, list, pass, session, store, isUnset } = await openAfter(true);
    clock.advance(11.9 * HOUR);
    session.start();
    await settle();
    list.leave();
    store.rings.receipt = store.rings.list;
    clock.advance(HOUR);
    session.tick();
    await settle();
    list.comeBack();
    await pass(30);
    assert.deepEqual(ringing(store), [`${TOMORROW} ${HARD_STOP}`]);
    assert.equal(isUnset(), false);
  });

  it('is no matter for a computer', async () => {
    const { isUnset, leaveFor } = await openAfter(false, { isComputer: true });
    await leaveFor(HOUR, false);
    assert.equal(isUnset(), false);
  });

  it('is not told to a tab that was closed', async () => {
    const { session, leaveFor, isUnset } = await openAfter(true);
    await session.day.addAppointment(LATER);
    session.close();
    await leaveFor(HOUR, false);
    assert.equal(isUnset(), false);
  });

  const ends: [string, (opened: Awaited<ReturnType<typeof openAfter>>) => unknown][] = [
    ['it is switched off', ({ settings, list }) => ((settings.rings.on = false), list.keepUp())],
    ['its time has come', ({ pass }) => pass(6 * HOUR)],
    ['it is off the plan', async ({ settings, session }) => {
      settings.hardStop = '';
      await session.day.removeAppointment(DENTIST);
      await session.notToday();
    }],
  ];
  for (const [when, act] of ends) {
    it(`is no matter any more once ${when}`, async () => {
      const opened = await openAfter(false);
      await act(opened);
      await settle();
      assert.equal(opened.isUnset(), false);
    });
  }

  it('is not said when it cannot be read, and the list is written all the same', async () => {
    class ReceiptLocked extends MemoryStore {
      override loadRings() {
        return Promise.reject(new Error('The file is locked.'));
      }
    }
    const { store, isUnset } = await openWithRings({ store: new ReceiptLocked(PLANNER) });
    assert.deepEqual([isUnset(), ringing(store)], [false, ALL]);
  });
});
