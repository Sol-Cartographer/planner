import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { FIRST_TIMER_SECONDS } from '../../src/core/run.ts';
import { KEEP_GOING_SECONDS, newSavedTimer } from '../../src/core/timer.ts';
import type { SavedTimer } from '../../src/core/timer.ts';
import type { MiniTask } from '../../src/core/types.ts';
import type { MemoryStore } from '../../src/store/memory.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY, makeTask } from '../helpers.ts';
import {
  BEEN_AWAY,
  LATER,
  OPENED_TODAY,
  PACKING,
  QUICK,
  SlowTimer,
  StubbornStore,
  URGENT,
  didIt,
  logged,
  minutesBeforeNoon,
  noteOf,
  openSession,
  settle,
  writeInNote,
} from './sessions.ts';
import type { SessionOptions } from './sessions.ts';

/** A session on the win screen of its first card, the start already paid. */
async function onWinScreen(options: SessionOptions = { tasks: [URGENT] }) {
  const opened = await openSession(options);
  opened.session.start();
  await didIt(opened.session);
  return opened;
}

describe('Start', () => {
  it('runs from the clock on the wall and wins at zero', async () => {
    const { session, clock, notices } = await openSession({ tasks: [URGENT] });
    session.start();
    assert.equal(session.getState().phase, 'running');
    assert.equal(session.getState().timer?.kind, 'start');

    clock.advance(120);
    session.tick();
    assert.equal(session.getState().timer?.left, 180);

    clock.advance(180);
    session.tick();
    await settle();
    assert.equal(session.getState().phase, 'won');
    assert.deepEqual(notices, ['Time is up']);
  });

  it('pays only once the work is done', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    session.start();
    assert.equal(session.getState().progress.timber, 0);
    await didIt(session);
    assert.equal(session.getState().progress.timber, 1);
    assert.equal(session.getState().reward?.reason, 'For starting');
  });

  it('pays for coming back too, on the first win after a gap', async () => {
    const { session } = await onWinScreen({ tasks: [URGENT], progress: BEEN_AWAY });
    assert.equal(session.getState().progress.timber, 3);
  });

  it('pays once, however often “I did it” is pressed', async () => {
    const { session, store } = await openSession({ tasks: [URGENT], progress: BEEN_AWAY });
    session.start();
    await Promise.all([didIt(session), didIt(session)]);
    assert.equal((await store.loadProgress()).timber, 3);
    assert.equal(session.getState().reward?.timber, 3);
  });

  it('goes by the note for what it pays: a start made on another device today was paid there', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    await writeInNote(store, 'urgent', { starts: 1, lastStarted: TODAY });
    session.start();
    await settle();
    await didIt(session);
    assert.equal(session.getState().phase, 'won');
    assert.equal(session.getState().progress.timber, 0);
  });

  it('holds when it is pressed straight after the card was switched or made smaller', async () => {
    for (const press of ['another', 'stuck'] as const) {
      const { session, store, clock } = await openSession({ tasks: [URGENT, QUICK] });
      session.start();
      const before = press === 'another' ? session.another() : session.stuck('tooBig');
      clock.advance(1);
      session.start();
      await before;
      await settle();
      assert.equal(session.getState().phase, 'running');
      assert.equal((await store.loadTimer())?.task, session.card?.task.id);
    }
  });

  it('runs even when the note cannot be saved', async () => {
    const store = new StubbornStore({ tasks: [URGENT], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    store.refusing = true;
    session.start();
    await settle();
    assert.equal(session.getState().phase, 'running');
    assert.equal(session.card?.task.starts, 0);
    assert.notEqual(await store.loadTimer(), null);
  });
});

describe('“I did it”', () => {
  /** The list of the packing task in its note, as `x` for a tick and `-` for none. */
  const ticks = async (store: MemoryStore) => (await noteOf(store, 'packing')).miniTasks.map((mini) => (mini.done ? 'x' : '-')).join('');

  it('ticks the mini task that is the step, so the next one is there when the card comes back', async () => {
    const { session, store } = await onWinScreen({ tasks: [PACKING] });
    assert.equal(await ticks(store), 'xx-');
    assert.equal(session.card?.step, 'Weigh the bag');
    assert.ok(logged(store).includes('ticked “Fold the shirts” in “Pack the bag”'));
  });

  it('finds the mini task again when the list was changed in the note', async () => {
    const { session, store } = await openSession({ tasks: [PACKING] });
    session.start();
    const above: MiniTask = { text: 'Find the bag', done: true };
    await writeInNote(store, 'packing', { miniTasks: [above, ...PACKING.miniTasks] });
    await didIt(session);
    assert.equal(await ticks(store), 'xxx-');
  });

  it('ticks one mini task and not the next as well when it is pressed twice', async () => {
    const { session, store } = await openSession({ tasks: [PACKING] });
    session.start();
    await Promise.all([didIt(session), didIt(session)]);
    assert.equal(await ticks(store), 'xx-');
  });

  it('shows the win and pays the same when the mini task is no longer in the note', async () => {
    const { session, store } = await openSession({ tasks: [PACKING] });
    session.start();
    await writeInNote(store, 'packing', { miniTasks: [] });
    await didIt(session);
    assert.equal(session.getState().phase, 'won');
    assert.equal(session.getState().progress.timber, 1);
  });

  it('ticks nothing for a look', async () => {
    const { store } = await onWinScreen({ tasks: [{ ...PACKING, flaggedDread: true }] });
    assert.equal(await ticks(store), 'x--');
  });

  it('ticks nothing for a step that was made smaller', async () => {
    const { session, store } = await openSession({ tasks: [PACKING] });
    await session.stuck('tooBig');
    session.start();
    await didIt(session);
    assert.equal(await ticks(store), 'x--');
  });

  it('means nothing in the first two seconds, when it is the second half of a double tap on Start', async () => {
    const { session, store, clock } = await openSession({ tasks: [PACKING] });
    session.start();
    clock.advance(1.9);
    await session.didIt();
    assert.equal(session.getState().phase, 'running');
    assert.equal(await ticks(store), 'x--');
    clock.advance(0.1);
    await session.didIt();
    assert.equal(session.getState().phase, 'won');
  });

  it('counts at once for a timer from another device, also when the clock there is ahead', async () => {
    const timer = newSavedTimer('urgent', 'start', minutesBeforeNoon(-1), FIRST_TIMER_SECONDS, null);
    const { session } = await openSession({ tasks: [URGENT], timer });
    await session.didIt();
    assert.equal(session.getState().phase, 'won');
  });

  // These say nothing about whether the step got finished.
  const silent: [string, number, (session: FocusSession) => Promise<unknown> | void][] = [
    ['a timer that runs to zero', FIRST_TIMER_SECONDS, () => undefined],
    ['“Keep going” after it', FIRST_TIMER_SECONDS, (session) => session.keepGoing()],
    ['“I did”, for a timer found long ended', FIRST_TIMER_SECONDS + 60 * 60, (session) => session.gotToIt()],
  ];
  for (const [what, seconds, act] of silent) {
    it(`is not what ${what} says, which ticks nothing`, async () => {
      const { session, store, clock } = await openSession({ tasks: [PACKING] });
      session.start();
      clock.advance(seconds);
      session.tick();
      await settle();
      await act(session);
      assert.equal(await ticks(store), 'x--');
    });
  }
});

describe('Keep going', () => {
  it('starts a 25-minute timer on the same card and says which kind it is', async () => {
    const { session } = await onWinScreen();
    await session.keepGoing();
    assert.equal(session.getState().phase, 'running');
    assert.deepEqual(session.getState().timer, { total: 25 * 60, left: 25 * 60, kind: 'keep-going' });
    assert.equal(session.card?.task.id, 'urgent');
  });

  it('is there only on the win screen', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    await session.keepGoing();
    assert.equal(session.getState().phase, 'card');
    session.start();
    await session.keepGoing();
    assert.equal(session.getState().timer?.kind, 'start');
  });

  it('is counted as a start and written to the log', async () => {
    const { session, store } = await onWinScreen();
    await session.keepGoing();
    const { starts, lastStarted } = await noteOf(store, 'urgent');
    assert.deepEqual({ starts, lastStarted }, { starts: 2, lastStarted: TODAY });
    assert.ok(logged(store).includes('kept going on “Urgent”'));
  });

  it('pays what a start pays each time it ends in a win, though today’s start was paid', async () => {
    const { session, clock } = await onWinScreen();
    await session.keepGoing();
    assert.equal(session.getState().progress.timber, 1);
    assert.equal(session.getState().reward, null);

    await didIt(session);
    assert.deepEqual(session.getState().reward, { timber: 1, stone: 0, reason: 'For keeping going' });

    await session.keepGoing();
    clock.advance(KEEP_GOING_SECONDS);
    session.tick();
    await settle();
    assert.equal(session.getState().progress.timber, 3);
  });

  it('pays nothing when it is abandoned', async () => {
    const { session } = await onWinScreen();
    await session.keepGoing();
    await session.notToday();
    assert.equal(session.getState().progress.timber, 1);
  });

  it('saves what the win screen asked before it goes on', async () => {
    const { session, store } = await onWinScreen();
    await session.keepGoing(4, 'Second paragraph.');
    const { felt, pickUp } = await noteOf(store, 'urgent');
    assert.deepEqual({ felt, pickUp }, { felt: 4, pickUp: 'Second paragraph.' });
  });

  it('stays on the win screen when that cannot be saved', async () => {
    const store = new StubbornStore({ tasks: [URGENT], progress: OPENED_TODAY });
    const { session } = await onWinScreen({ store });
    store.refusing = true;
    await session.keepGoing(4, 'Second paragraph.');
    assert.equal(session.getState().phase, 'won');
    assert.equal(session.getState().problem, 'That could not be saved just now. Your notes are as they were.');
  });
});

describe('telling the app a timer began', () => {
  it('happens at Start and at Keep going, with the seconds', async () => {
    const { session, handoffs } = await onWinScreen();
    await session.keepGoing();
    await settle();
    assert.deepEqual(handoffs, [FIRST_TIMER_SECONDS, KEEP_GOING_SECONDS]);
  });

  it('happens only once the timer is saved, since it may take the person out of the app', async () => {
    const store = new SlowTimer({ tasks: [URGENT], progress: OPENED_TODAY });
    const savedWhenTold: Promise<SavedTimer | null>[] = [];
    const { session } = await openSession({ store, timerStarted: () => savedWhenTold.push(store.loadTimer()) });
    session.start();
    assert.equal(savedWhenTold.length, 0);
    await settle();
    await settle();
    assert.equal((await savedWhenTold[0])?.task, 'urgent');
  });

  it('does not happen for a timer that is only picked up again', async () => {
    const timer = newSavedTimer('urgent', 'start', minutesBeforeNoon(2), FIRST_TIMER_SECONDS, null);
    const { session, handoffs } = await openSession({ tasks: [URGENT], timer });
    await settle();
    assert.equal(session.getState().phase, 'running');
    assert.deepEqual(handoffs, []);
  });

  it('changes nothing when the app fails at it', async () => {
    const fails = () => {
      throw new Error('No such Shortcut.');
    };
    const { session } = await openSession({ tasks: [URGENT, QUICK, LATER], timerStarted: fails });
    session.start();
    await settle();
    assert.equal(session.getState().phase, 'running');
    await didIt(session);
    assert.equal(session.getState().progress.timber, 1);
  });
});

describe('a dreaded task', () => {
  it('pays stone for the first start ever, and goes on as a look while its timer runs', async () => {
    const dreaded = makeTask({ id: 'dentist', title: 'Call the dentist', step: 'Find the number.', flaggedDread: true });
    const { session } = await openSession({ tasks: [dreaded] });
    session.start();
    assert.equal(session.card?.step, 'Only look. Find the number.');
    await didIt(session);
    assert.deepEqual(session.getState().reward, { timber: 1, stone: 1, reason: 'For facing it' });
  });
});
