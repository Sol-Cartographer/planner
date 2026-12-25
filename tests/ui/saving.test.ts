import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { TestElement } from './page.ts';
import { BLOCK_SHEET, OPEN_MINI, PAUSE_MS, PENCIL, WIN, openAt, pause } from './typing.ts';
import type { Place } from './typing.ts';

const SHEETS: [string, Place][] = [
  ['in the pencil', PENCIL],
  ['in an open mini task', OPEN_MINI],
  ['in the sheet of a block', BLOCK_SHEET],
];

/** Counts how often something is written into a field. In a browser the cursor jumps to the end each time. */
function countWrites(field: TestElement): () => number {
  let { value } = field;
  let writes = 0;
  Object.defineProperty(field, 'value', {
    get: () => value,
    set: (written: string) => {
      value = written;
      writes += 1;
    },
  });
  return () => writes;
}

for (const [where, place] of [...SHEETS, ['on the win screen', WIN] as const]) {
  const [first, second, last] = place.typed;

  describe(`what is typed ${where}`, () => {
    it('is saved once the typing pauses, and not before', async () => {
      const { type, drawAgain, inNotes, was } = await openAt(place);
      await type(first);
      await pause(PAUSE_MS - 1);
      await type(second);
      await pause(PAUSE_MS - 1);
      await drawAgain();
      assert.equal(await inNotes(), was);
      await pause(1);
      assert.equal(await inNotes(), second);
    });

    it('is saved without anything being drawn, said, logged or paid', async () => {
      const { session, store, type } = await openAt(place);
      const allElse = () => ({ ...session.getState(), tasks: null, blocks: null, logged: store.log.length, next: store.next });
      const before = allElse();
      let drawn = 0;
      session.subscribe(() => (drawn += 1));
      for (const text of place.typed) {
        await type(text);
        await pause();
      }
      assert.deepEqual([drawn, allElse()], [0, before]);
    });

    it('is not disturbed by a save that is slow, nor by the app telling of it, nor by what is drawn meanwhile', async () => {
      const { session, store, screen, type, drawAgain, inNotes } = await openAt(place);
      await type(first);
      store.wait();
      await pause();
      const field = screen.field(place.field);
      const writes = countWrites(field);
      const tell = () => [session.noteChanged('call'), session.noteChanged('packing'), session.planChanged()];
      const toldEarly = tell();
      await drawAgain();
      await type(second);
      await store.goOn();
      await Promise.all([...toldEarly, ...tell()]);
      await drawAgain();
      assert.equal(await inNotes(), first);
      assert.ok(screen.field(place.field) === field && screen.page().activeElement === field);
      // The one is the typing itself.
      assert.deepEqual([field.value, writes()], [second, 1]);
      await pause();
      assert.equal(await inNotes(), second);
    });

    it('is saved to the last letter when the app is left in the middle of a save', async () => {
      const { session, store, type, inNotes } = await openAt(place);
      await type(first);
      store.wait();
      await pause();
      await type(second);
      await pause();
      await type(last);
      session.leave();
      await store.goOn();
      assert.equal(await inNotes(), last);
    });

    it('gives way to what was there before when the field is emptied again', async () => {
      const { type, drawAgain, inNotes, was } = await openAt(place);
      await type(first);
      await pause();
      await drawAgain();
      await type('');
      await pause();
      assert.equal(await inNotes(), was);
    });

    it('stays when it cannot be saved, and is saved with the next that is typed', async () => {
      const { session, store, screen, type, inNotes, was } = await openAt(place);
      const field = screen.field(place.field);
      store.refusing = true;
      await type(first);
      store.wait();
      await pause();
      await type(second);
      await pause();
      await store.goOn();
      assert.match(session.getState().problem ?? '', /could not be saved/);
      assert.ok(screen.field(place.field) === field);
      assert.deepEqual([field.value, await inNotes()], [second, was]);
      store.refusing = false;
      await type(last);
      await pause();
      assert.deepEqual([session.getState().problem, await inNotes()], [null, last]);
    });
  });
}

for (const [where, place] of SHEETS) {
  const [first, second] = place.typed;

  describe(`what was typed ${where} as that closes`, () => {
    for (const slow of ['half typed words', 'old ones']) {
      it(`is not on screen any more when it was taken back, however slowly the ${slow} are saved`, async () => {
        const { session, store, type, drawAgain, close, was = '' } = await openAt(place);
        const shown = () => JSON.stringify([session.getState().tasks, session.getState().run, session.getState().blocks]);
        const before = shown();
        let drawn = '';
        session.subscribe(() => (drawn = shown()));
        await type(first);
        if (slow === 'half typed words') store.wait();
        await pause();
        await drawAgain();
        await type(was);
        if (slow === 'old ones') store.wait();
        await pause();
        await close();
        await store.goOn();
        assert.equal(drawn, before);
      });
    }

    it('is there again the next time when it could not be saved', async () => {
      const { store, type, close, reopen, inField, inNotes } = await openAt(place);
      await type(first);
      await pause();
      store.refusing = true;
      await type(second);
      await close();
      store.refusing = false;
      await reopen();
      assert.deepEqual([inField(), await inNotes()], [second, first]);
      await close();
      assert.equal(await inNotes(), second);
    });

    it('is not there the next time when it was taken back, though it could not be saved before', async () => {
      const { session, store, type, close, reopen, inNotes, was = '' } = await openAt(place);
      store.refusing = true;
      await type(first);
      session.leave();
      await pause();
      store.refusing = false;
      await type(was);
      await close();
      await reopen();
      await close();
      assert.equal(await inNotes(), was);
    });
  });
}
