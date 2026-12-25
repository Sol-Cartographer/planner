import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { FIRST_TIMER_SECONDS } from '../../src/core/run.ts';
import type { MiniTask, Task } from '../../src/core/types.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import { CannotChange } from '../../src/store/store.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY, makeTask } from '../helpers.ts';
import {
  LATER,
  OPENED_TODAY,
  PACKING,
  QUICK,
  STRONG_DAY,
  StubbornStore,
  TOMORROW,
  URGENT,
  edit,
  logged,
  noteOf,
  openSession,
  runIds,
  settle,
  writeInNote,
} from './sessions.ts';

type Act = (session: FocusSession) => Promise<unknown> | void;

const CANNOT_SAVE = 'That could not be saved just now. Nothing was changed.';
const GONE = 'That task is gone, so its card went too.';

const ready: Act = () => undefined;
const win: Act = (session) => {
  session.start();
  return session.didIt();
};
const editTitle = (title: string): Act => (session) => edit(session, PACKING, { title });

describe('what the person writes in a note while Focus is open', () => {
  const [charger, shirts, weigh] = PACKING.miniTasks as [MiniTask, MiniTask, MiniTask];
  const bag: MiniTask = { text: 'Find the bag', done: false, remarks: ['  the red one'] };
  /** A date, words in the body, a tick, and a mini task put in above the others. */
  const written: Partial<Task> = {
    due: '2026-12-31',
    why: 'The train leaves at nine.',
    pickUp: 'Ask for Ana.',
    miniTasks: [bag, charger, shirts, { ...weigh, done: true }],
  };
  const list = (...miniTasks: MiniTask[]) => ({ miniTasks: [...miniTasks, { ...weigh, done: true }] });
  const renamed = { ...charger, text: 'Charger' };
  const started = { starts: 1, lastStarted: TODAY };
  const finished = { done: TODAY, lastDone: `${TODAY}T12:00:00` };

  const actions: [string, Act, Act, Partial<Task>][] = [
    ['Start', ready, (session) => session.start(), started],
    ['Keep going', win, (session) => session.keepGoing(4), { ...started, starts: 2, felt: 4 }],
    ['finishing', win, (session) => session.finish(4, ''), { ...started, felt: 4, ...finished }],
    ['keeping', win, (session) => session.keep(4, ''), { ...started, felt: 4 }],
    ['“Already done”', ready, (session) => session.alreadyDone(), finished],
    ['the Undo of a finish', (session) => session.alreadyDone(), (session) => session.takeBack(), {}],
    ['opening it again', (session) => session.alreadyDone(), (session) => session.openAgain('packing'), {}],
    ['“Not today”', ready, (session) => session.notToday(), { reviewOn: TOMORROW, deferrals: 1, lastDeferred: TODAY }],
    ['the Undo of “Not today”', (session) => session.notToday(), (session) => session.takeBack(), {}],
    ['“I’m scared of it”', ready, (session) => session.stuck('scared'), { flaggedDread: true }],
    ['how bad it is expected to feel', ready, (session) => session.expect(8), { expected: 8 }],
    ['an edit', ready, editTitle('Pack'), { title: 'Pack' }],
    ['a tick', ready, (session) => session.minis.tick('packing', 1, true), list(bag, charger, { ...shirts, done: true })],
    ['a mini task renamed', ready, (session) => session.minis.rename('packing', 0, 'Find the charger', 'Charger'), list(bag, renamed, shirts)],
    ['a mini task removed', ready, (session) => session.minis.remove('packing', 0), list(bag, shirts)],
    ['a mini task moved', ready, (session) => session.minis.move('packing', 0, 1), list(bag, shirts, charger)],
  ];
  for (const [what, prepare, act, effect] of actions) {
    it(`stays through ${what}`, async () => {
      const { session, store } = await openSession({ tasks: [PACKING] });
      await prepare(session);
      await writeInNote(store, 'packing', written);
      await act(session);
      await settle();
      assert.deepEqual(await noteOf(store, 'packing'), { ...PACKING, ...written, ...effect });
      assert.deepEqual(session.getState().tasks, await store.loadTasks());
    });
  }

  it('comes onto the card with the next thing the person does', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    await writeInNote(store, 'urgent', { title: 'Really urgent' });
    await session.expect(8);
    assert.equal(session.card?.task.title, 'Really urgent');
  });
});

describe('a change to a task', () => {
  it('is on the screen at once, before the note has answered', async () => {
    const { session } = await openSession({ tasks: [PACKING] });
    const saving = session.minis.tick('packing', 1, true);
    assert.equal(session.card?.step, 'Weigh the bag');
    await saving;
  });

  it('never touches the number of cards, or the length of the timer', async () => {
    const { session } = await openSession({ tasks: [PACKING, URGENT] });
    await session.stuck('scared');
    const { run, position } = session.getState();
    await session.expect(8);
    await editTitle('Pack')(session);
    assert.equal(session.getState().run.length, run.length);
    assert.equal(session.getState().position, position);
    assert.equal(run[position]?.seconds, 120);
  });
});

describe('a note that cannot be saved', () => {
  const actions: [string, Act, Act][] = [
    ['Keep going', win, (session) => session.keepGoing()],
    ['finishing', win, (session) => session.finish(null, '')],
    ['keeping', win, (session) => session.keep(4, 'Page two.')],
    ['“Already done”', ready, (session) => session.alreadyDone()],
    ['“Not today”', ready, (session) => session.notToday()],
    ['an edit', ready, editTitle('Pack')],
    ['a tick', ready, (session) => session.minis.tick('packing', 1, true)],
  ];
  for (const [what, prepare, act] of actions) {
    it(`stops ${what} there, with everything as it was, and works again later`, async () => {
      const store = new StubbornStore({ tasks: [PACKING, URGENT, LATER], progress: STRONG_DAY });
      const { session } = await openSession({ store });
      session.show(runIds(session).indexOf('packing'));
      await prepare(session);
      const { tasks, run, position, phase, progress } = session.getState();

      store.refusing = true;
      await act(session);
      const now = session.getState();
      assert.equal(now.problem, CANNOT_SAVE);
      assert.deepEqual([now.tasks, now.run, now.position, now.phase, now.progress], [tasks, run, position, phase, progress]);

      store.refusing = false;
      await act(session);
      assert.equal(session.getState().problem, null);
      assert.notDeepEqual(session.getState().tasks, tasks);
    });
  }

  it('leaves the Undo of “Not today” to be tried again', async () => {
    const store = new StubbornStore({ tasks: [URGENT, QUICK], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    await session.notToday();
    store.refusing = true;
    await session.takeBack();
    assert.equal(session.getState().canUndo, true);
    store.refusing = false;
    await session.takeBack();
    assert.deepEqual(runIds(session), ['quick', 'urgent']);
  });

  it('does not take away a problem that is about something else', async () => {
    const store = new MemoryStore({ tasks: [URGENT], progress: OPENED_TODAY });
    store.loadTray = () => Promise.reject(new Error('Not downloaded.'));
    const { session } = await openSession({ store });
    await session.expect(8);
    assert.match(session.getState().problem ?? '', /could not be read/);
  });

  it('says so when Focus can never change the note as it is written', async () => {
    const store = new MemoryStore({ tasks: [URGENT], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    store.changeTask = () => Promise.reject(new CannotChange());
    await session.expect(8);
    assert.match(session.getState().problem ?? '', /as they are written/);
  });
});

describe('a note that is gone', () => {
  const start: Act = (session) => {
    session.start();
    return settle();
  };
  const phases: [string, Act][] = [
    ['card', ready],
    ['running', start],
    ['won', win],
  ];
  const ways: [string, Act][] = [
    ['when the person does something with it', (session) => session.expect(8)],
    ['when the app tells of it', (session) => session.noteChanged('quick')],
  ];
  for (const [phase, prepare] of phases) {
    for (const [when, act] of ways) {
      it(`takes its card along in the ${phase} phase, ${when}`, async () => {
        const { session, store } = await openSession({ tasks: [QUICK, URGENT] });
        await prepare(session);
        assert.equal(session.getState().phase, phase);
        await store.trashTask('quick');
        await act(session);
        await settle();
        const now = session.getState();
        assert.deepEqual([now.phase, now.status, now.timer], ['card', GONE, null]);
        assert.deepEqual(now.tasks.map((task) => task.id), ['urgent']);
        assert.deepEqual(runIds(session), ['urgent']);
        assert.equal(await store.loadTimer(), null);
        assert.deepEqual((await store.loadTasks()).map((task) => task.id), ['urgent']);
      });
    }
  }

  it('takes the question about its timer along', async () => {
    const { session, store, clock } = await openSession({ tasks: [QUICK, URGENT] });
    session.start();
    clock.advance(FIRST_TIMER_SECONDS + 60 * 60);
    session.tick();
    await store.trashTask('quick');
    await session.noteChanged('quick');
    await settle();
    assert.equal(session.getState().phase, 'card');
    assert.equal(session.getState().asked, null);
    assert.equal(await store.loadTimer(), null);
  });

  it('is still paid for when it goes in the middle of a win, and leaves no win screen over the next card', async () => {
    const { session, store } = await openSession({ tasks: [QUICK, URGENT] });
    session.start();
    await settle();
    await store.trashTask('quick');
    await Promise.all([session.didIt(), session.noteChanged('quick')]);
    assert.equal(session.getState().phase, 'card');
    assert.equal(session.card?.task.id, 'urgent');
    assert.equal(session.getState().progress.timber, 1);
  });

  it('takes a later card along and leaves the one that is worked', async () => {
    const { session, store } = await openSession({ tasks: [QUICK, URGENT] });
    session.start();
    await store.trashTask('urgent');
    await session.noteChanged('urgent');
    assert.deepEqual(runIds(session), ['quick']);
    assert.equal(session.getState().phase, 'running');
  });

  it('leaves a card already dealt with where it is', async () => {
    const { session, store } = await openSession({ tasks: [QUICK, URGENT] });
    await win(session);
    await session.keep(null, '');
    await store.trashTask('quick');
    await session.noteChanged('quick');
    assert.deepEqual(runIds(session), ['quick', 'urgent']);
    assert.equal(session.getState().status, 'Kept for later');
  });

  it('goes without a word when it had no card, and leaves an Undo on offer', async () => {
    const { session, store } = await openSession({ tasks: [QUICK, URGENT, LATER] });
    await session.notToday();
    await store.trashTask('later');
    await session.noteChanged('later');
    assert.equal(session.getState().status, 'Back tomorrow');
    assert.equal(session.getState().canUndo, true);
  });

  it('closes the sheet that was about it', async () => {
    const { session, store } = await openSession({ tasks: [QUICK, URGENT, LATER] });
    await session.openAbout('minis', 'later');
    await store.trashTask('later');
    await session.minis.add('later', ['Find the pen']);
    assert.equal(session.getState().sheet, null);
    assert.equal(session.getState().subject, null);
  });

  it('cannot be brought back by the Undo of “Not today”, which says so', async () => {
    const { session, store } = await openSession({ tasks: [QUICK, URGENT] });
    await session.notToday();
    await store.trashTask('quick');
    await session.takeBack();
    assert.deepEqual(runIds(session), ['urgent']);
    assert.equal(session.getState().status, GONE);
    assert.equal(session.getState().canUndo, false);
  });
});

describe('the island', () => {
  it('keeps what another view or device earned meanwhile', async () => {
    const first = await openSession({ tasks: [URGENT, QUICK] });
    const second = await openSession({ store: first.store });
    await first.session.alreadyDone();
    await second.session.setEnergy('low');
    assert.equal(second.session.getState().progress.timber, 2);
    await second.session.alreadyDone();
    assert.equal((await first.store.loadProgress()).timber, 4);
  });

  it('is never shown larger than it is when a reward cannot be written, and the win screen comes all the same', async () => {
    const store = new StubbornStore({ tasks: [URGENT], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    session.start();
    await settle();
    store.refusing = true;
    await session.didIt();
    const { phase, reward, progress, problem } = session.getState();
    assert.deepEqual({ phase, reward, problem }, { phase: 'won', reward: null, problem: CANNOT_SAVE });
    assert.equal(progress.timber, 0);
  });
});

describe('the log', () => {
  it('has a title’s links and tags as plain words, so it makes no backlink and no tag', async () => {
    const { session, store } = await openSession({ tasks: [makeTask({ title: 'Pay [[Rent|the rent]] #home' })] });
    await session.alreadyDone();
    assert.equal(logged(store).at(-1), 'finished “Pay the rent \\#home” (already done)');
  });
});
