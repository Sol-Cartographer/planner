import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { listOf } from '../../src/core/rings.ts';
import type { Block } from '../../src/core/types.ts';
import { DEFAULT_SETTINGS } from '../../src/settings.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import { ALL, DENTIST, HARD_STOP, HOUR, LETTER, LETTER_BLOCK, LETTER_RINGS, PLANNED, PLANNER, openWithRings, ringing, ringsOf } from './rings.ts';
import { OPENED_TODAY, settle } from './sessions.ts';

type Change = Parameters<MemoryStore['changeRings']>[0];

describe('the file of the list', () => {
  it('is written once for all that changes in one go, and not again while a timer runs or time goes by', async () => {
    const { pass, session, store } = await openWithRings(PLANNED);
    session.start();
    await pass(60);
    session.tick();
    await settle();
    assert.equal(store.ringLists.length, 2);
    await session.didIt();
    await pass(4 * HOUR);
    assert.equal(store.ringLists.length, 3);
  });

  it('is left alone when it says the same already, as another device may have written it', async () => {
    const { store } = await openWithRings(PLANNED);
    const other = new MemoryStore(PLANNER);
    other.rings.list = store.rings.list;
    await openWithRings({ store: other });
    assert.deepEqual(other.ringLists, []);
  });

  it('keeps what another device has put there, as long as nothing changes here', async () => {
    const { pass, store } = await openWithRings(PLANNED);
    const theirs = listOf(ringsOf(store).slice(0, -1));
    store.rings.list = theirs;
    await pass(3 * HOUR);
    assert.equal(store.rings.list, theirs);
  });

  it('stays as it was while a note cannot be read, because a task may be missing here', async () => {
    class PlanLocked extends MemoryStore {
      override loadBlocks(): Promise<Block[]> {
        return Promise.reject(new Error('The file is locked.'));
      }
    }
    const { store, session } = await openWithRings({ store: new PlanLocked(PLANNER) });
    session.start();
    await settle();
    assert.equal(store.rings.list, null);
  });

  it('is not even looked for as long as the person has not switched it on, and one that another device keeps stays', async () => {
    class Watched extends MemoryStore {
      asked = 0;

      override loadRings() {
        this.asked += 1;
        return super.loadRings();
      }

      override changeRings(change: Change) {
        this.asked += 1;
        return super.changeRings(change);
      }
    }
    const store = new Watched(PLANNER);
    const { session, leaveFor } = await openWithRings({ store, set: DEFAULT_SETTINGS.rings });
    session.start();
    await leaveFor(HOUR, false);
    assert.equal(store.asked, 0);
  });

  it('is emptied once it is switched off, and filled again when that is taken back', async () => {
    const { list, settings, store } = await openWithRings(PLANNED);
    for (const [on, rings] of [[false, []], [true, ALL]] as const) {
      settings.rings.on = on;
      list.keepUp();
      list.keepUp();
      await settle();
      assert.deepEqual(ringing(store), rings);
    }
    assert.equal(store.ringLists.length, 3);
  });
});

describe('a list that takes long to write, or cannot be written', () => {
  class Slow extends MemoryStore {
    arrive: () => void = () => undefined;

    override async changeRings(change: Change) {
      await new Promise<void>((resolve) => (this.arrive = resolve));
      await super.changeRings(change);
    }
  }

  it('keeps nothing waiting on the screen', async () => {
    const { session } = await openWithRings({ store: new Slow({ progress: OPENED_TODAY, tasks: [LETTER] }) });
    assert.equal(await session.day.plan('letter', LETTER_BLOCK), true);
    session.start();
    await session.didIt();
    assert.equal(session.getState().phase, 'won');
  });

  it('is written one after the other, so that the newest is what stays', async () => {
    const store = new Slow(PLANNER);
    const { session } = await openWithRings({ store });
    await session.day.removeAppointment(DENTIST);
    for (let turn = 0; turn < 3; turn += 1) {
      store.arrive();
      await settle();
    }
    assert.deepEqual(ringing(store), [LETTER_RINGS, HARD_STOP]);
  });

  it('is tried again at the next change, and nothing is said of it', async () => {
    class Locked extends MemoryStore {
      isLocked = true;

      override async changeRings(change: Change) {
        if (this.isLocked) throw new Error('The file is locked.');
        await super.changeRings(change);
      }
    }
    const store = new Locked(PLANNER);
    const { pass, session } = await openWithRings({ store });
    assert.deepEqual([store.rings.list, session.getState().problem], [null, null]);
    store.isLocked = false;
    await pass(60);
    assert.deepEqual(ringing(store), ALL);
  });
});
