import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { TestElement } from './page.ts';
import { BLOCK_LENGTH, BLOCK_SHEET, OPEN_MINI, PAUSE_MS, PENCIL, WIN, openAt, pause } from './typing.ts';
import type { Place } from './typing.ts';

const SHEETS: [string, Place][] = [
  ['in the pencil', PENCIL],
  ['in an open mini task', OPEN_MINI],
  ['in the sheet of a block', BLOCK_SHEET],
  ['as the length of a block', BLOCK_LENGTH],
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

    it('keeps its field and its cursor through a slow save, what the app tells of it and what is drawn', async () => {
      const { session, store, screen, type, drawAgain } = await openAt(place);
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
      assert.ok(screen.field(place.field) === field && screen.page().activeElement === field);
      // The one is the typing itself.
      assert.deepEqual([field.value, writes()], [second, 1]);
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

    it('stays in its field when it cannot be saved', async () => {
      const { store, screen, type } = await openAt(place);
      const field = screen.field(place.field);
      await type(first);
      store.wait();
      await pause();
      await type(second);
      store.refusing = true;
      await store.goOn();
      assert.ok(screen.field(place.field) === field);
      assert.equal(field.value, second);
    });

    it('is saved with the next that is typed when it could not be saved before', async () => {
      const { store, type, inNotes } = await openAt(place);
      store.refusing = true;
      await type(first);
      await pause();
      store.refusing = false;
      await type(last);
      await pause();
      assert.equal(await inNotes(), last);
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
        await close();
        await store.goOn();
        assert.equal(drawn, before);
      });
    }

    /** Opens the place again after the first was saved there and the second refused. */
    async function openAfterRefusal() {
      const opened = await openAt(place);
      await opened.type(first);
      await pause();
      opened.store.refusing = true;
      await opened.type(second);
      await opened.close();
      opened.store.refusing = false;
      await opened.reopen();
      return opened;
    }

    it('is there again the next time when it could not be saved', async () => {
      const { inField } = await openAfterRefusal();
      assert.equal(inField(), second);
    });

    it('is saved the next time when it could not be saved', async () => {
      const { close, inNotes } = await openAfterRefusal();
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
