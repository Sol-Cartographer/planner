import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { nextNoteText } from '../../src/core/next.ts';
import { FIRST_TIMER_SECONDS } from '../../src/core/run.ts';
import { newSavedTimer } from '../../src/core/timer.ts';
import type { Task } from '../../src/core/types.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { OPENED_TODAY, didIt, makeSession, minutesBeforeNoon, openSession, settle } from './sessions.ts';
import type { SessionOptions } from './sessions.ts';

const INVOICE = makeTask({ id: 'invoice', title: 'Send the invoice', step: 'Open last month’s invoice.', due: TODAY });
const RENT = makeTask({ id: 'rent', title: 'Pay the rent', step: 'Open the bank.', minutes: 5 });
const LETTER = makeTask({ id: 'letter', title: 'Answer the letter', step: 'Find the letter.', minutes: 60 });

/** The note as it reads for a card that shows the task's own step. */
const noteFor = ({ title, step }: Task) => nextNoteText({ title, step });
const NOTHING = 'Nothing is waiting.\n\nCatch a thought and it becomes your first card.\n\n[Open Focus](obsidian://focus)\n';

/** A session whose note has been written. */
async function openAndSettle(options: SessionOptions = {}) {
  const opened = await openSession(options);
  await settle();
  return opened;
}

/** Ends the run of the invoice and the rent, both done. */
const finishBoth = async (session: FocusSession) => {
  await session.alreadyDone();
  await session.alreadyDone();
};

const editTitle = (title: string) => (session: FocusSession) =>
  session.edit(RENT, { title, step: '', due: '', minutes: RENT.minutes, urgency: null });

describe('the note that says what is next', () => {
  it('names the first card, its step and the way back to Focus', async () => {
    const { store } = await openAndSettle({ tasks: [INVOICE] });
    assert.equal(store.next, 'Send the invoice\n\nFirst: Open last month’s invoice.\n\n[Open Focus](obsidian://focus)\n');
  });

  it('names the card on screen, which is the warm-up and not the most urgent task', async () => {
    const { store } = await openAndSettle({ tasks: [INVOICE, RENT] });
    assert.equal(store.next, noteFor(RENT));
  });

  it('names the card of a timer found still running', async () => {
    const timer = newSavedTimer('invoice', 'start', minutesBeforeNoon(1), FIRST_TIMER_SECONDS, null);
    const { store } = await openAndSettle({ tasks: [INVOICE, RENT], timer });
    assert.equal(store.next, noteFor(INVOICE));
  });

  it('gives the gentler step of a dreaded task never started, as its card does', async () => {
    const dreaded = makeTask({ id: 'dentist', title: 'Call the dentist', step: 'Find the number.', flaggedDread: true });
    const { store } = await openAndSettle({ tasks: [dreaded] });
    assert.equal(store.next, nextNoteText({ title: 'Call the dentist', step: 'Only look. Find the number.' }));
  });

  it('is not written before the planner has opened', async () => {
    const { session, store } = makeSession({ tasks: [INVOICE] });
    session.setMode('full');
    await settle();
    assert.equal(store.next, null);
  });

  const follows: [string, (session: FocusSession) => Promise<unknown> | void, string][] = [
    ['“Already done”', (session) => session.alreadyDone(), noteFor(INVOICE)],
    ['“Another”', (session) => session.another(), noteFor(LETTER)],
    ['“Not today”', (session) => session.notToday(), noteFor(INVOICE)],
    ['“Not today” and its Undo', (session) => session.notToday().then(() => session.undoNotToday()), noteFor(RENT)],
    ['the choice of a later card', (session) => session.show(1), noteFor(INVOICE)],
    ['a thought that does not move the card', (session) => session.capture('Call Sam'), noteFor(RENT)],
    ['a new title', editTitle('Pay it'), noteFor({ ...RENT, title: 'Pay it' })],
    ['the end of the run, with what tomorrow offers first', (session) => finishBoth(session), noteFor(LETTER)],
    ['“One more”', (session) => finishBoth(session).then(() => session.oneMore()), noteFor(LETTER)],
  ];
  for (const [what, act, note] of follows) {
    it(`follows ${what}`, async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE, RENT, LETTER] });
      await act(session);
      await settle();
      assert.equal(store.next, note);
    });
  }

  it('takes up the smaller step “I’m stuck” gives', async () => {
    const { session, store } = await openAndSettle({ tasks: [INVOICE] });
    await session.stuck('tooBig');
    await settle();
    assert.equal(store.next, nextNoteText({ title: INVOICE.title, step: session.card!.step }));
  });

  it('still names a task that was kept, or put off until tomorrow, once nothing else is left', async () => {
    const kept = await openAndSettle({ tasks: [INVOICE] });
    kept.session.start();
    await didIt(kept.session);
    await kept.session.keep(null, '');
    const putOff = await openAndSettle({ tasks: [INVOICE] });
    await putOff.session.notToday();
    await settle();
    assert.equal(kept.store.next, noteFor(INVOICE));
    assert.equal(putOff.store.next, noteFor(INVOICE));
  });

  it('says nothing is waiting in an empty planner, and when what is left waits on someone', async () => {
    const empty = await openAndSettle();
    const waiting = await openAndSettle({ tasks: [makeTask({ waitingOn: 'Sam' })] });
    assert.equal(empty.store.next, NOTHING);
    assert.equal(waiting.store.next, NOTHING);
  });

  it('is written once for as long as it says the same, through timer, win, sheets and reloads', async () => {
    const { session, store, clock } = await openAndSettle({ tasks: [INVOICE, RENT] });
    session.setMode('full');
    session.toggleSheet('look');
    await session.setEnergy('strong');
    session.start();
    clock.advance(30);
    session.tick();
    await session.didIt();
    await session.keepGoing(3, 'Half way.');
    await didIt(session);
    await session.open();
    await settle();
    assert.equal(store.next, noteFor(RENT));
    assert.equal(store.nextWrites, 1);
  });

  it('is plain words: a title’s links and tags make no backlink and no tag', async () => {
    const linked = makeTask({ title: 'Pay [[Rent|the rent]] to [[a link]] #tag', step: 'Open [[Bank]] #money' });
    const { store } = await openAndSettle({ tasks: [linked] });
    assert.equal(store.next, 'Pay the rent to a link \\#tag\n\nFirst: Open Bank \\#money\n\n[Open Focus](obsidian://focus)\n');
  });

  it('lands in the order the changes were made, however long a write takes', async () => {
    const landed: string[] = [];
    class SlowFirst extends MemoryStore {
      override async saveNext(text: string) {
        if (text === noteFor(RENT)) await settle();
        landed.push(text);
      }
    }
    const { session } = await openSession({ store: new SlowFirst({ tasks: [INVOICE, RENT], progress: OPENED_TODAY }) });
    await session.alreadyDone();
    await settle();
    await settle();
    assert.deepEqual(landed, [noteFor(RENT), noteFor(INVOICE)]);
  });

  it('never fails an action or raises a problem when it cannot be written', async () => {
    class CannotSaveNext extends MemoryStore {
      override async saveNext(): Promise<void> {
        throw new Error('The note could not be written.');
      }
    }
    const { session } = await openSession({ store: new CannotSaveNext({ tasks: [INVOICE, RENT], progress: OPENED_TODAY }) });
    await session.alreadyDone();
    await settle();
    assert.equal(session.getState().problem, null);
    assert.equal(session.card?.task.id, 'invoice');
  });
});
