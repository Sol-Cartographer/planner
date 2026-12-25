import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { MiniTask, Task } from '../../src/core/types.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { makeTask } from '../helpers.ts';
import { OPENED_TODAY, PACKING, URGENT, logged, noteOf, openSession, settle, writeInNote } from './sessions.ts';

/** A list as `x Find the charger`, with `-` for what is not ticked. */
const lines = ({ miniTasks }: Task) => miniTasks.map(({ text, done }) => `${done ? 'x' : '-'} ${text}`);
const shown = (session: FocusSession) => lines(session.getState().tasks.find((task) => task.id === 'packing')!);

describe('the mini tasks of a task', () => {
  it('are added at the end, one for every line that says something', async () => {
    const { session, store } = await openSession({ tasks: [PACKING] });
    assert.equal(await session.minis.add('packing', ['Find the pen\n\n- [x] Buy socks']), true);
    assert.deepEqual(lines(await noteOf(store, 'packing')).slice(3), ['- Find the pen', 'x Buy socks']);
  });

  it('are ticked, and the card goes on to the next', async () => {
    const { session, store } = await openSession({ tasks: [PACKING] });
    await session.minis.tick('packing', 1, true);
    assert.equal(session.card?.step, 'Weigh the bag');
    assert.deepEqual(logged(store).at(-1), 'ticked “Fold the shirts” in “Pack the bag”');
  });

  it('pay nothing for a tick, and log nothing when it is taken off or was there already', async () => {
    const { session, store } = await openSession({ tasks: [PACKING] });
    await session.minis.tick('packing', 0, true);
    await session.minis.tick('packing', 0, false);
    assert.equal(session.card?.step, 'Find the charger');
    assert.equal(logged(store).some((line) => line.startsWith('ticked')), false);
    assert.equal(session.getState().progress.timber, 0);
  });

  it('can be given other words, and another place', async () => {
    const { session, store } = await openSession({ tasks: [PACKING] });
    await session.minis.rename('packing', 2, 'Weigh the bag', 'Weigh it');
    await session.minis.move('packing', 2, -1);
    assert.deepEqual(lines(await noteOf(store, 'packing')), ['x Find the charger', '- Weigh it', '- Fold the shirts']);
  });

  it('come back with the remarks that were written under them', async () => {
    const remarks = ['  the blue ones', '  and the white one'];
    const [charger, shirts, weigh] = PACKING.miniTasks as [MiniTask, MiniTask, MiniTask];
    const packing = { ...PACKING, miniTasks: [charger, { ...shirts, remarks }, weigh] };
    const { session, store } = await openSession({ tasks: [packing] });
    await session.minis.remove('packing', 1);
    await session.undo();
    assert.deepEqual(await noteOf(store, 'packing'), packing);
  });

  it('can be changed for a task that is not on a card', async () => {
    const away = makeTask({ id: 'away', reviewOn: '2026-12-20', miniTasks: [{ text: 'Ring them', done: false }] });
    const { session, store } = await openSession({ tasks: [URGENT, away] });
    await session.minis.tick('away', 0, true);
    assert.deepEqual(lines(await noteOf(store, 'away')), ['x Ring them']);
  });

  it('can be changed in every phase, and the timer runs on as it was', async () => {
    const { session, clock } = await openSession({ tasks: [PACKING] });
    session.start();
    clock.advance(60);
    session.tick();
    const { timer } = session.getState();
    await session.minis.tick('packing', 1, true);
    assert.equal(session.getState().phase, 'running');
    assert.deepEqual(session.getState().timer, timer);
    await session.didIt();
    await session.minis.tick('packing', 2, false);
    assert.equal(session.getState().phase, 'won');
  });
});

describe('a press on a list that is older than the note', () => {
  it('finds the mini task by its words, wherever it is by now', async () => {
    const { session, store } = await openSession({ tasks: [PACKING] });
    await writeInNote(store, 'packing', { miniTasks: [{ text: 'Find the bag', done: false }, ...PACKING.miniTasks] });
    await session.minis.tick('packing', 1, true);
    const inNote = lines(await noteOf(store, 'packing'));
    assert.deepEqual(inNote, ['- Find the bag', 'x Find the charger', 'x Fold the shirts', '- Weigh the bag']);
    assert.deepEqual(shown(session), inNote);
  });

  it('changes nothing when the mini task is gone, and shows the list as it now is', async () => {
    const { session, store } = await openSession({ tasks: [PACKING] });
    await writeInNote(store, 'packing', { miniTasks: [{ text: 'Find the bag', done: false }] });
    await session.minis.tick('packing', 1, true);
    await session.minis.remove('packing', 5);
    assert.deepEqual(lines(await noteOf(store, 'packing')), ['- Find the bag']);
    assert.deepEqual(shown(session), ['- Find the bag']);
    assert.equal(session.getState().undoLine, null);
    assert.equal(logged(store).some((line) => line.startsWith('ticked')), false);
  });
});

describe('two quick ticks', () => {
  const BOTH = ['x Find the charger', 'x Fold the shirts', 'x Weigh the bag'];

  it('both hold, and neither vanishes from the screen while the other is saved', async () => {
    const { session, store } = await openSession({ tasks: [PACKING] });
    const ticks = Promise.all([session.minis.tick('packing', 1, true), session.minis.tick('packing', 2, true)]);
    const seen: string[][] = [];
    session.subscribe(() => seen.push(shown(session)));
    await ticks;
    assert.deepEqual(lines(await noteOf(store, 'packing')), BOTH);
    for (const list of [shown(session), ...seen]) assert.deepEqual(list, BOTH);
  });

  it('land in the order they were pressed, however long the first takes', async () => {
    class SlowFirst extends MemoryStore {
      private isFirst = true;
      override async changeTask(...change: Parameters<MemoryStore['changeTask']>) {
        const wasFirst = this.isFirst;
        this.isFirst = false;
        if (wasFirst) await settle();
        return super.changeTask(...change);
      }
    }
    const store = new SlowFirst({ tasks: [PACKING], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    await Promise.all([session.minis.tick('packing', 1, true), session.minis.tick('packing', 1, false)]);
    assert.deepEqual(await noteOf(store, 'packing'), PACKING);
  });

  for (const [refused, left] of [
    [1, ['x Find the charger', '- Fold the shirts', 'x Weigh the bag']],
    [2, ['x Find the charger', 'x Fold the shirts', '- Weigh the bag']],
  ] as const) {
    it(`leave the other when number ${refused} cannot be saved`, async () => {
      class RefusesOne extends MemoryStore {
        private asked = 0;
        override changeTask(...change: Parameters<MemoryStore['changeTask']>) {
          this.asked += 1;
          return this.asked === refused ? Promise.reject(new Error('The file is locked.')) : super.changeTask(...change);
        }
      }
      const store = new RefusesOne({ tasks: [PACKING], progress: OPENED_TODAY });
      const { session } = await openSession({ store });
      await Promise.all([session.minis.tick('packing', 1, true), session.minis.tick('packing', 2, true)]);
      assert.deepEqual(lines(await noteOf(store, 'packing')), left);
      assert.deepEqual(shown(session), left);
    });
  }
});
