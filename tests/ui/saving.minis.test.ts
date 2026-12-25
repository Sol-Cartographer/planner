import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { MiniTask } from '../../src/core/types.ts';
import type { MemoryStore } from '../../src/store/memory.ts';
import { PACKING, noteOf, settle, writeInNote } from './sessions.ts';
import { OPEN_MINI, openAt, pause } from './typing.ts';

const [CHARGER, SHIRTS, WEIGH] = PACKING.miniTasks as [MiniTask, MiniTask, MiniTask];

describe('a mini task that is being reworded', () => {
  const words = async (store: MemoryStore) => (await noteOf(store, 'packing')).miniTasks.map(({ text }) => text);

  it('is saved without a new one that is half typed, which waits until the sheet is left', async () => {
    const { store, screen, type, close } = await openAt(OPEN_MINI);
    await type('Weigh both bags');
    await screen.type('Add one', 'Find the k');
    await pause();
    assert.deepEqual(await words(store), [CHARGER.text, SHIRTS.text, 'Weigh both bags']);
    await close();
    assert.deepEqual(await words(store), [CHARGER.text, SHIRTS.text, 'Weigh both bags', 'Find the k']);
  });

  describe('until another one is opened in the middle of a save', () => {
    async function openAnother() {
      const opened = await openAt(OPEN_MINI);
      await opened.type('Weigh both');
      opened.store.wait();
      await pause();
      await opened.type('Weigh both bags');
      await opened.screen.press('Change “Fold the shirts”');
      return opened;
    }

    it('is saved to the last letter', async () => {
      const { store } = await openAnother();
      await store.goOn();
      assert.deepEqual(await words(store), [CHARGER.text, SHIRTS.text, 'Weigh both bags']);
    });

    it('leaves that one open', async () => {
      const { store, inField } = await openAnother();
      await store.goOn();
      assert.equal(inField(), SHIRTS.text);
    });
  });

  it('is in the list with its new words as soon as another one is opened, before they are saved', async () => {
    const { store, screen, type } = await openAt(OPEN_MINI);
    store.wait();
    await type('Weigh both bags');
    await screen.press('Change “Fold the shirts”');
    await assert.doesNotReject(screen.press('Change “Weigh both bags”'));
  });

  describe('and cannot be saved, while other changes of its note wait behind it', () => {
    /** The list shows what was to be saved until all of these are answered. */
    async function refuse({ session, store }: Awaited<ReturnType<typeof openAt>>) {
      for (const place of [0, 1, 0, 1]) void session.minis.tick('packing', place, true);
      store.refusing = true;
      await store.goOn();
    }

    it('keeps its field', async () => {
      const opened = await openAt(OPEN_MINI);
      const field = opened.screen.field(OPEN_MINI.field);
      opened.store.wait();
      await opened.type('Weigh both');
      await pause();
      await opened.type('Weigh both bags');
      opened.session.leave();
      await refuse(opened);
      assert.ok(opened.screen.field(OPEN_MINI.field) === field);
    });

    it('is open again when it was just closed', async () => {
      const opened = await openAt(OPEN_MINI);
      opened.store.wait();
      await opened.type('Weigh both bags');
      opened.screen.field('Add one').focus();
      await settle();
      await refuse(opened);
      assert.equal(opened.inField(), 'Weigh both bags');
    });
  });

  it('can be taken off the list, and none of its words come back', async () => {
    const { store, screen, type, close } = await openAt(OPEN_MINI);
    await type('Weigh both');
    await pause();
    await type('Weigh both bags');
    await screen.press('Take it off the list');
    await close();
    assert.deepEqual(await words(store), [CHARGER.text, SHIRTS.text]);
  });

  const writtenSince: [string, MiniTask[]][] = [
    ['the old ones again', [CHARGER, SHIRTS, WEIGH]],
    ['other ones', [CHARGER, SHIRTS, { ...WEIGH, text: 'Weigh both bags and the box' }]],
    ['none of them', [CHARGER, SHIRTS]],
  ];
  for (const [what, miniTasks] of writtenSince) {
    it(`adds no new one when its words were saved and the note has ${what} since`, async () => {
      const { session, store, type, close } = await openAt(OPEN_MINI);
      await type('Weigh both bags');
      await pause();
      await writeInNote(store, 'packing', { miniTasks });
      await session.noteChanged('packing');
      await settle();
      await close();
      assert.deepEqual(await words(store), miniTasks.map(({ text }) => text));
    });
  }

  it('leaves words that were never saved to a new one when it is gone from the note', async () => {
    const { session, store, screen, type } = await openAt(OPEN_MINI);
    await type('Weigh both bags');
    // The keyboard is in the note, which is open beside Focus.
    screen.page().activeElement = screen.page().body;
    await writeInNote(store, 'packing', { miniTasks: [CHARGER, SHIRTS] });
    await session.noteChanged('packing');
    await settle();
    assert.equal(screen.field('Add one').value, 'Weigh both bags');
  });

  it('closes when it is gone from the note, and is not taken for one with the words that it had before', async () => {
    const { session, store, screen, type } = await openAt(OPEN_MINI);
    await session.minis.add('packing', [WEIGH.text]);
    await type('Weigh both bags');
    await pause();
    await writeInNote(store, 'packing', { miniTasks: [CHARGER, SHIRTS, WEIGH] });
    await session.noteChanged('packing');
    await settle();
    assert.throws(() => screen.field(OPEN_MINI.field));
  });

  it('is told from the next one that is opened, even when both had the same words', async () => {
    const { session, store, screen } = await openAt({ ...OPEN_MINI, field: 'Add one' });
    await session.minis.add('packing', ['Call', 'Call']);
    await pause();
    await screen.press('Change “Call”');
    await screen.type('Its words', 'Call Ana');
    await screen.press('Change “Call”');
    assert.deepEqual((await words(store)).slice(3), ['Call Ana', 'Call']);
    assert.equal(screen.field('Its words').value, 'Call');
  });

  it('takes the Undo of “Not today” away once it closes', async () => {
    const { session, type, close } = await openAt(OPEN_MINI, (session) => session.notToday());
    await type('Weigh both bags');
    await close();
    assert.equal(session.getState().canUndo, false);
  });
});

describe('a new mini task that cannot be added', () => {
  async function refuse() {
    const opened = await openAt({ ...OPEN_MINI, field: 'Add one' });
    opened.store.refusing = true;
    await opened.type('Find the key');
    return opened;
  }

  it('is in its field again at once', async () => {
    const { screen, inField } = await refuse();
    await screen.press('Add');
    assert.equal(inField(), 'Find the key');
  });

  it('is there the next time when the sheet was closed', async () => {
    const { close, reopen, inField } = await refuse();
    await close();
    await reopen();
    assert.equal(inField(), 'Find the key');
  });
});
