import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dreadRecord } from '../../src/core/dread.ts';
import { FIRST_TIMER_SECONDS } from '../../src/core/run.ts';
import { NO_TIDY_CONSENT } from '../../src/core/tidy.ts';
import type { TidyConsent } from '../../src/core/tidy.ts';
import { newSavedTimer } from '../../src/core/timer.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { makeTask } from '../helpers.ts';
import { OPENED_TODAY, QUICK, URGENT, didIt, minutesBeforeNoon, openSession, runIds, writeInNote } from './sessions.ts';

const VERSION = '0.4.0';
const YES: TidyConsent = { answer: 'yes', version: VERSION };
const NOT_NOW: TidyConsent = { answer: 'notNow', version: VERSION };

const FINISHED = makeTask({ id: 'finished', title: 'Finished', done: '2026-12-10' });
const LONG_DONE = makeTask({ id: 'long-done', title: 'Long done', done: '2026-11-02' });
const OLD_LOGS = { '2026-11-29': '- 09:00 opened\n', '2026-11-30': '- 08:15 opened\n' };
const COULD_NOT_MOVE = 'Some notes could not be moved. They are where they were, and nothing was lost.';

/** A store whose vault refuses every move and every merge. */
class CannotMove extends MemoryStore {
  override async moveTask() {
    return false;
  }

  override async mergeDailyLog() {
    return false;
  }
}

const cannotMove = (...tasks: (typeof URGENT)[]) => new CannotMove({ tasks, dailyLogs: OLD_LOGS, progress: OPENED_TODAY });

describe('the note of a finished task', () => {
  it('moves to the archive as the task is finished, on the win screen or as “already done”', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
    await session.alreadyDone();
    assert.deepEqual(await store.loadShelves(), { tasks: ['urgent'], archive: ['quick'] });
    session.start();
    await didIt(session);
    await session.finish(null, '');
    assert.deepEqual(await store.loadShelves(), { tasks: [], archive: ['urgent', 'quick'] });
  });

  it('stays when the card is kept for later', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    session.start();
    await didIt(session);
    await session.keep(null, '');
    assert.deepEqual(await store.loadShelves(), { tasks: ['urgent'], archive: [] });
  });

  it('may stay where it is when it cannot be moved: the task is finished all the same', async () => {
    const { session } = await openSession({ store: cannotMove(URGENT, QUICK) });
    await session.alreadyDone();
    assert.equal(session.getState().status, 'Finished. That one is done.');
    assert.equal(session.getState().problem, null);
    assert.equal(session.card?.task.id, 'urgent');
  });

  it('is still read from the archive, so “How it really felt” has it', async () => {
    const rated = makeTask({ id: 'rated', title: 'Call the bank', done: '2026-12-13', flaggedDread: true, expected: 8, felt: 4 });
    const { session } = await openSession({ tasks: [URGENT, rated], archived: ['rated'] });
    assert.deepEqual(dreadRecord(session.getState().tasks, 5).entries, [{ title: 'Call the bank', expected: 8, felt: 4 }]);
  });

  it('goes back among the open tasks on opening once its `done` was cleared, also when the tidy was put off', async () => {
    const reopened = makeTask({ id: 'reopened', title: 'Reopened' });
    const { session, store } = await openSession({ tasks: [reopened, FINISHED], archived: ['reopened'], consent: NOT_NOW });
    assert.deepEqual(await store.loadShelves(), { tasks: ['reopened', 'finished'], archive: [] });
    assert.equal(session.card?.task.id, 'reopened');
  });

  it('is left alone by an opening that a running timer turns away', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, FINISHED], archived: ['finished'] });
    session.start();
    await writeInNote(store, 'finished', { done: null });
    await session.open();
    assert.deepEqual(await store.loadShelves(), { tasks: ['urgent'], archive: ['finished'] });
  });
});

describe('the tidy question', () => {
  it('is not put to an empty planner, or when every note is where it belongs', async () => {
    assert.equal((await openSession()).session.getState().tidyOffer, null);
    const tidy = await openSession({ tasks: [URGENT, FINISHED], archived: ['finished'] });
    assert.equal(tidy.session.getState().tidyOffer, null);
  });

  it('says how many notes and logs there are, and moves nothing before the answer', async () => {
    const { session, store, plugin } = await openSession({ tasks: [URGENT, FINISHED, LONG_DONE], dailyLogs: OLD_LOGS });
    assert.deepEqual(session.getState().tidyOffer, { finished: 2, dailyLogs: 2 });
    assert.deepEqual(await store.loadShelves(), { tasks: ['urgent', 'finished', 'long-done'], archive: [] });
    assert.deepEqual(store.trashed, []);
    assert.deepEqual(plugin.consent, NO_TIDY_CONSENT);
  });

  it('is asked for logs alone', async () => {
    const { session } = await openSession({ tasks: [URGENT], dailyLogs: OLD_LOGS });
    assert.deepEqual(session.getState().tidyOffer, { finished: 0, dailyLogs: 2 });
  });

  it('is asked for finished notes alone', async () => {
    const { session } = await openSession({ tasks: [FINISHED] });
    assert.deepEqual(session.getState().tidyOffer, { finished: 1, dailyLogs: 0 });
  });

  it('is worked out again on every opening', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, FINISHED] });
    await store.moveTask('finished', 'archive');
    await session.open();
    assert.equal(session.getState().tidyOffer, null);
  });

  it('is shown over a waiting card only, and never over a timer, a win or “Did you get to it?”', async () => {
    const { session, clock } = await openSession({ tasks: [URGENT, FINISHED] });
    const offer = { finished: 1, dailyLogs: 0 };
    assert.deepEqual(session.tidyQuestion, offer);

    session.start();
    assert.equal(session.tidyQuestion, null);
    clock.advance(FIRST_TIMER_SECONDS + 60 * 60);
    session.tick();
    assert.equal(session.getState().phase, 'asked');
    assert.equal(session.tidyQuestion, null);
    await session.gotToIt();
    assert.equal(session.tidyQuestion, null);
    await session.keep(null, '');
    assert.deepEqual(session.tidyQuestion, offer);
  });
});

describe('a timer picked up on opening', () => {
  it('does not keep the tidy question from being worked out', async () => {
    const timer = newSavedTimer('urgent', 'start', minutesBeforeNoon(1), FIRST_TIMER_SECONDS, null);
    const { session } = await openSession({ tasks: [URGENT, FINISHED], timer });
    assert.equal(session.getState().phase, 'running');
    assert.deepEqual(session.getState().tidyOffer, { finished: 1, dailyLogs: 0 });
  });
});

describe('“Yes, tidy”', () => {
  it('archives the finished notes, joins the daily logs, remembers the yes and says it is done', async () => {
    const { session, store, plugin } = await openSession({ tasks: [URGENT, FINISHED, LONG_DONE], dailyLogs: OLD_LOGS });
    await session.tidy();
    assert.deepEqual(await store.loadShelves(), { tasks: ['urgent'], archive: ['finished', 'long-done'] });
    assert.equal(store.logNotes.get('2026-11'), '## 2026-11-29\n\n- 09:00 opened\n\n## 2026-11-30\n\n- 08:15 opened\n');
    assert.deepEqual(store.trashed, ['2026-11-29', '2026-11-30']);
    assert.deepEqual(plugin.consent, YES);
    assert.equal(session.getState().tidyOffer, null);
    assert.equal(session.saysTidied, true);
  });

  it('takes the question away at the press, before anything has moved', async () => {
    const { session } = await openSession({ tasks: [URGENT, FINISHED] });
    const tidying = session.tidy();
    assert.equal(session.getState().tidyOffer, null);
    await tidying;
  });

  it('leaves the tasks, the run and an Undo on offer as they were', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK, FINISHED] });
    await session.notToday();
    const { run, tasks, status } = session.getState();
    await session.tidy();
    assert.equal(session.getState().run, run);
    assert.equal(session.getState().tasks, tasks);
    assert.equal(session.getState().status, status);
    assert.equal(session.getState().canUndo, true);
    await session.undoNotToday();
    assert.deepEqual(runIds(session), ['quick', 'urgent']);
  });

  const movesOn: [string, (session: FocusSession) => Promise<unknown> | void][] = [
    ['the timer starts', (session) => session.start()],
    ['another card is shown', (session) => session.another()],
    ['a thought is caught', (session) => session.capture('Call the vet')],
    ['the notes are read again', (session) => session.open()],
  ];
  for (const [what, act] of movesOn) {
    it(`stops saying it is done once ${what}`, async () => {
      const { session } = await openSession({ tasks: [URGENT, QUICK, FINISHED] });
      await session.tidy();
      await act(session);
      assert.equal(session.getState().tidied, false);
    });
  }

  it('goes on saying it is done while a sheet is opened and closed', async () => {
    const { session } = await openSession({ tasks: [URGENT, FINISHED] });
    await session.tidy();
    session.openSheet('look');
    session.closeSheet();
    assert.equal(session.getState().tidied, true);
  });

  it('says so plainly when the vault refuses, and still remembers the yes', async () => {
    const { session, plugin } = await openSession({ store: cannotMove(URGENT, FINISHED) });
    await session.tidy();
    assert.equal(session.getState().problem, COULD_NOT_MOVE);
    assert.equal(session.getState().tidied, false);
    assert.equal(session.getState().tidyOffer, null);
    assert.deepEqual(plugin.consent, YES);
  });

  it('lets later openings tidy strays without a word, whether it works or not', async () => {
    const works = await openSession({ tasks: [URGENT, FINISHED], dailyLogs: OLD_LOGS, consent: YES });
    assert.deepEqual(await works.store.loadShelves(), { tasks: ['urgent'], archive: ['finished'] });
    const refused = await openSession({ store: cannotMove(URGENT, FINISHED), consent: YES });
    for (const { session } of [works, refused]) {
      const { tidyOffer, tidied, problem, status } = session.getState();
      assert.deepEqual([tidyOffer, tidied, problem, status], [null, false, null, 'One small beginning']);
    }
  });
});

describe('“Not now”', () => {
  it('moves nothing, remembers the answer and leaves an Undo on offer', async () => {
    const { session, store, plugin } = await openSession({ tasks: [URGENT, QUICK, FINISHED], dailyLogs: OLD_LOGS });
    await session.notToday();
    await session.tidyLater();
    assert.equal(session.getState().tidyOffer, null);
    assert.equal(session.getState().canUndo, true);
    assert.deepEqual(plugin.consent, NOT_NOW);
    assert.deepEqual(await store.loadShelves(), { tasks: ['urgent', 'quick', 'finished'], archive: [] });
    assert.deepEqual(store.trashed, []);
  });

  it('is asked again once in each new version, and never sooner', async () => {
    const { session, plugin } = await openSession({ tasks: [URGENT, FINISHED], consent: NOT_NOW });
    assert.equal(session.getState().tidyOffer, null);
    plugin.version = '0.4.1';
    await session.open();
    assert.deepEqual(session.getState().tidyOffer, { finished: 1, dailyLogs: 0 });
    await session.tidyLater();
    await session.open();
    assert.equal(session.getState().tidyOffer, null);
  });
});

describe('asking for the tidy by command', () => {
  it('puts the question even after “Not now”, with the notes counted as they are now', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, FINISHED, LONG_DONE], consent: NOT_NOW });
    await store.moveTask('finished', 'archive');
    assert.equal(await session.offerTidy(), true);
    assert.deepEqual(session.getState().tidyOffer, { finished: 1, dailyLogs: 0 });
  });

  it('answers false when there is nothing to tidy', async () => {
    const { session } = await openSession({ tasks: [URGENT, FINISHED], archived: ['finished'] });
    assert.equal(await session.offerTidy(), false);
    assert.equal(session.getState().tidyOffer, null);
  });

  it('tidies at once after an earlier yes, and says how it went', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, FINISHED], archived: ['finished'], consent: YES });
    await store.moveTask('finished', 'tasks');
    assert.equal(await session.offerTidy(), true);
    assert.equal(session.getState().tidied, true);
    assert.deepEqual(await store.loadShelves(), { tasks: ['urgent'], archive: ['finished'] });

    const refused = await openSession({ store: cannotMove(URGENT, FINISHED), consent: YES });
    assert.equal(await refused.session.offerTidy(), true);
    assert.equal(refused.session.getState().problem, COULD_NOT_MOVE);
  });

  it('takes “Tidied” away when it puts the question again', async () => {
    const { session, store, plugin } = await openSession({ tasks: [URGENT, FINISHED] });
    await session.tidy();
    await store.moveTask('finished', 'tasks');
    plugin.consent = NOT_NOW;
    await session.offerTidy();
    assert.equal(session.getState().tidied, false);
    assert.deepEqual(session.getState().tidyOffer, { finished: 1, dailyLogs: 0 });
  });
});
