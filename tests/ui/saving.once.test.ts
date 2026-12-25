import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { TODAY } from '../helpers.ts';
import { logged, noteOf, writeInNote } from './sessions.ts';
import { BLOCK, BLOCK_SHEET, PAUSE_MS, PENCIL, openAt, pause } from './typing.ts';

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
    const { session, type, close, was = '' } = await openAfterPutOff();
    await type('Call Ana');
    await pause();
    await type(was);
    await close();
    const { status, canUndo } = session.getState();
    assert.deepEqual([status, canUndo], ['Back tomorrow', true]);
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
