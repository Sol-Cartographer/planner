import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { MiniTask } from '../../src/core/types.ts';
import type { MemoryStore } from '../../src/store/memory.ts';
import { TODAY } from '../helpers.ts';
import { PACKING, logged, noteOf, settle, writeInNote } from './sessions.ts';
import { BLOCK, BLOCK_SHEET, OPEN_MINI, PAUSE_MS, PENCIL, openAt, pause } from './typing.ts';

const [CHARGER, SHIRTS, WEIGH] = PACKING.miniTasks as [MiniTask, MiniTask, MiniTask];

describe('what is typed in the pencil', () => {
  /** With another card just put off, which can be taken back. */
  const openAfterPutOff = () => openAt(PENCIL, (session) => session.notToday());

  it('changes the card, the words over it and an Undo only when it closes', async () => {
    const { session, type, close } = await openAfterPutOff();
    const shown = () => {
      const { status, canUndo } = session.getState();
      return [session.card?.task.title, status, canUndo];
    };
    await type('Call Ana');
    await pause();
    assert.deepEqual(shown(), ['Call mum', 'Back tomorrow', true]);
    await close();
    assert.deepEqual(shown(), ['Call Ana', 'Card changed', false]);
  });

  for (const [when, milliseconds] of [['nothing of it is saved yet', 0], ['it is still being saved', PAUSE_MS]] as const) {
    it(`is on the card as soon as it closes, also when ${when}`, async () => {
      const { session, store, type, close } = await openAt(PENCIL, (session) => session.showCard('call'));
      await type('Call Ana');
      store.wait();
      await pause(milliseconds);
      await close();
      assert.equal(session.card?.task.title, 'Call Ana');
    });
  }

  it('is not spoken of when all is as it was again by then', async () => {
    const { session, type, close, inNotes, was } = await openAfterPutOff();
    await type('Call Ana');
    await pause();
    await type(was ?? '');
    await close();
    const { status, canUndo } = session.getState();
    assert.deepEqual([await inNotes(), status, canUndo], [was, 'Back tomorrow', true]);
  });

  it('is not spoken of when the last of it could not be saved', async () => {
    const { session, store, type, close } = await openAfterPutOff();
    await type('Call Ann');
    await pause();
    store.refusing = true;
    await type('Call Ana');
    await close();
    assert.equal(session.getState().status, 'Back tomorrow');
  });

  it('writes only what was changed there since the last time, when the note was changed meanwhile', async () => {
    const { store, screen, type, close } = await openAt(PENCIL);
    await type('Call Ana');
    await pause();
    await writeInNote(store, 'call', { title: 'Ring Ana', due: '2026-12-31' });
    await screen.press('7');
    await pause();
    await close();
    const { title, due, urgency } = await noteOf(store, 'call');
    assert.deepEqual({ title, due, urgency }, { title: 'Ring Ana', due: '2026-12-31', urgency: 7 });
  });

  it('leaves what somebody else has written since when the field is emptied again', async () => {
    const { store, type, inNotes } = await openAt(PENCIL);
    await type('Call Ana');
    await pause();
    await writeInNote(store, 'call', { title: 'Ring Ana' });
    await type('');
    await pause();
    assert.equal(await inNotes(), 'Ring Ana');
  });

  it('never comes back over newer words, however late it turns out that it could not be saved', async () => {
    const { store, type, close, reopen, inField } = await openAt(PENCIL);
    store.wait();
    await type('Call Anna');
    await pause();
    await close();
    const reopened = reopen();
    store.refusing = true;
    await store.goOn();
    await reopened;
    store.refusing = false;
    await type('Call Ana');
    await close();
    await reopen();
    assert.equal(inField(), 'Call Ana');
  });

  it('leaves every other field as the note says by the next time when it could not be saved', async () => {
    const { store, screen, type, close, reopen } = await openAt(PENCIL);
    store.refusing = true;
    await type('Call Ana');
    await close();
    store.refusing = false;
    await writeInNote(store, 'call', { due: '2026-12-31' });
    await reopen();
    assert.equal(screen.field('focus-edit-due').value, '2026-12-31');
  });

  it('leaves the lengths to choose from as they were', async () => {
    const { store, screen, drawAgain } = await openAt(PENCIL);
    await screen.press('30 min');
    await pause();
    await drawAgain();
    await screen.press('45 min');
    await pause();
    assert.equal((await noteOf(store, 'call')).minutes, 45);
  });
});

describe('a block that is moved more than once before its sheet closes', () => {
  it('is said and logged once, with the time it has at last', async () => {
    const { session, store, type, close } = await openAt(BLOCK_SHEET);
    const lines = store.log.length;
    for (const time of BLOCK_SHEET.typed) {
      await type(time);
      await pause();
    }
    // As the page is hidden and then the sheet is closed.
    session.leave();
    await close();
    assert.equal(session.getState().dayLine, 'Planned for 16:30');
    assert.deepEqual(logged(store).slice(lines), ['planned “Call mum” for 16:30']);
  });

  it('is not drawn on another day before that either', async () => {
    const { session, screen } = await openAt(BLOCK_SHEET);
    let drawn = 0;
    session.subscribe(() => (drawn += 1));
    await screen.press('Tomorrow');
    await pause();
    assert.equal(drawn, 0);
  });

  it('can be taken off the plan, also while it is still being moved', async () => {
    const { store, screen, type } = await openAt(BLOCK_SHEET);
    await type('15:00');
    store.wait();
    await pause();
    await type('16:00');
    await screen.press('Take it off the plan');
    await store.goOn();
    await pause();
    assert.deepEqual(await store.loadBlocks(TODAY, TODAY), []);
  });

  it('comes back with Undo as it was in the plan, and not as it was chosen since', async () => {
    const { session, screen, type, reopen, inField } = await openAt(BLOCK_SHEET);
    await type('15:00');
    await pause();
    await type('16:00');
    await screen.press('Take it off the plan');
    await session.undo();
    await reopen();
    assert.equal(inField(), '15:00');
  });

  it('is moved after all when it could not be taken off', async () => {
    const { store, screen, type, close, inNotes } = await openAt(BLOCK_SHEET);
    await type('15:00');
    store.refusing = true;
    await screen.press('Take it off the plan');
    store.refusing = false;
    await close();
    assert.equal(await inNotes(), '15:00');
  });

  it('leaves the Undo of another one on offer until then', async () => {
    const other = { ...BLOCK, time: '17:00' };
    const { session, type, close } = await openAt(BLOCK_SHEET, async ({ day }) => {
      await day.plan('call', other);
      await day.removeBlock(other);
    });
    const { undoLine } = session.getState();
    await type('15:00');
    await pause();
    // The app tells of every note that was written, also by Focus.
    await session.planChanged();
    assert.deepEqual([undoLine, session.getState().undoLine], ['“Call mum” is off the plan', undoLine]);
    await close();
    assert.equal(session.getState().undoLine, null);
  });
});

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

  it('is saved to the last letter also when another one is opened meanwhile, which stays open', async () => {
    const { store, screen, type } = await openAt(OPEN_MINI);
    await type('Weigh both');
    store.wait();
    await pause();
    await type('Weigh both bags');
    await screen.press('Change “Fold the shirts”');
    await store.goOn();
    assert.deepEqual(await words(store), [CHARGER.text, SHIRTS.text, 'Weigh both bags']);
    assert.equal(screen.field(OPEN_MINI.field).value, SHIRTS.text);
    await screen.press('Change “Weigh both bags”');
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
      assert.deepEqual([opened.inField(), opened.screen.field('Add one').value], ['Weigh both bags', '']);
    });
  });

  it('can be taken off the list, and none of its words come back', async () => {
    const { store, screen, type } = await openAt(OPEN_MINI);
    await type('Weigh both');
    await pause();
    await type('Weigh both bags');
    await screen.press('Take it off the list');
    await pause();
    assert.deepEqual(await words(store), [CHARGER.text, SHIRTS.text]);
    assert.equal(screen.field('Add one').value, '');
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
