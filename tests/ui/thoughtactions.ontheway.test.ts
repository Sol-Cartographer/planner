import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MemoryStore } from '../../src/store/memory.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY } from '../helpers.ts';
import { slowAssistant } from './assistants.ts';
import {
  OPENED_TODAY,
  PACKING,
  START_SECONDS,
  TellsFirst,
  URGENT,
  makeSession,
  openSession,
  renameNote,
  settle,
  writeInNote,
} from './sessions.ts';
import type { SessionOptions } from './sessions.ts';

type Opened = Awaited<ReturnType<typeof openSession>>;

const LONG_AWAY = START_SECONDS + 60 * 60;

/** A session whose timer runs on its first card. */
async function whileRunning(options: SessionOptions = { tasks: [URGENT] }): Promise<Opened> {
  const opened = await openSession(options);
  opened.session.start();
  await settle();
  return opened;
}

const caughtTitles = (session: FocusSession) => session.caughtOnTheWay.map(({ title }) => title);

/** Lets the time go by unseen, and looks at the timer again. */
async function comeBackAfter({ session, clock }: Opened, seconds: number): Promise<void> {
  clock.advance(seconds);
  session.tick();
  await settle();
}

describe('a thought kept in the middle of a step', () => {
  /** Has the phone write a thought into the tray, as it does with one that was said to it. */
  const sayToPhone = async ({ session, store }: Opened, thought: string) => {
    await store.addToTray(thought);
    await session.readTray();
    await session.sortTray();
  };
  const ways: [string, (opened: Opened) => Promise<unknown>, SessionOptions?][] = [
    ['typed', ({ session }) => session.capture('Buy stamps')],
    ['handed to an assistant that is still busy with it', ({ session }) => session.capture('stamps!!'), { assistant: slowAssistant().assistant }],
    ['said to a phone', (opened) => sayToPhone(opened, 'Buy stamps')],
  ];
  for (const [how, keep, options] of ways) {
    it(`leads back to that step when it was ${how}, and changes nothing else on the card`, async () => {
      const opened = await whileRunning({ tasks: [URGENT], ...options });
      const { session } = opened;
      session.openSheet('capture');
      await keep(opened);
      session.closeSheet();
      const { thoughtsKept, phase, sheet } = session.getState();
      assert.deepEqual({ thoughtsKept, phase, sheet }, { thoughtsKept: 1, phase: 'running', sheet: null });
      assert.deepEqual([session.card?.task.id, session.card?.step], ['urgent', 'Open the file.']);
    });
  }

  it('goes on leading back once the assistant has answered', async () => {
    const { assistant, answer } = slowAssistant();
    const { session } = await whileRunning({ tasks: [URGENT], assistant });
    await session.capture('stamps!!');
    await answer('Buy stamps');
    assert.equal(session.getState().thoughtsKept, 1);
  });

  it('leads back anew each time, and not for an empty field', async () => {
    const { session } = await whileRunning();
    for (const thought of ['Buy stamps', '  ', 'Call mum']) await session.capture(thought);
    assert.equal(session.getState().thoughtsKept, 2);
  });

  const ends: [string, (session: FocusSession) => unknown][] = [
    ['the next step comes up', (session) => session.minis.tick('packing', 1, true)],
    ['the step is made smaller', (session) => session.stuck('tooBig')],
    ['another card comes up', (session) => session.another()],
    ['the timer is won', (session) => session.didIt()],
  ];
  for (const [when, act] of ends) {
    it(`no longer leads back once ${when}`, async () => {
      const { session } = await whileRunning({ tasks: [PACKING, URGENT] });
      await session.capture('Buy stamps');
      await act(session);
      assert.equal(session.getState().thoughtsKept, 0);
    });
  }

  it('does not lead back to the same step in the next stretch', async () => {
    const { session } = await whileRunning();
    await session.capture('Buy stamps');
    await session.didIt();
    await session.keepGoing();
    assert.equal(session.getState().thoughtsKept, 0);
  });

  it('leads nowhere while no timer runs, or when one has ended that nobody has looked at since', async () => {
    const { session, clock } = await openSession({ tasks: [URGENT] });
    await session.capture('Buy stamps');
    assert.equal(session.getState().thoughtsKept, 0);
    session.start();
    clock.advance(LONG_AWAY);
    await session.capture('Call mum');
    assert.equal(session.getState().thoughtsKept, 0);
  });
});

describe('what was caught on the way', () => {
  it('stands on the win screen in the order it came, and nowhere else', async () => {
    const { session } = await whileRunning();
    for (const thought of ['Buy stamps', 'Call mum']) await session.capture(thought);
    assert.deepEqual(caughtTitles(session), []);
    await session.didIt();
    assert.deepEqual(caughtTitles(session), ['Buy stamps', 'Call mum']);
    await session.keep(null, '');
    assert.deepEqual(caughtTitles(session), []);
  });

  it('is not what was caught before the start, or on the win screen itself', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    await session.capture('Before');
    session.start();
    await session.didIt();
    await session.capture('After');
    assert.deepEqual(caughtTitles(session), []);
  });

  it('is of one stretch only: after “Keep going” the next win has its own', async () => {
    const { session } = await whileRunning();
    await session.capture('Buy stamps');
    await session.didIt();
    await session.keepGoing();
    await session.capture('Call mum');
    await session.didIt();
    assert.deepEqual(caughtTitles(session), ['Call mum']);
  });

  for (const [late, how] of [[60, 'is won as it is found just ended'], [60 * 60, 'is asked about and won with a yes']] as const) {
    it(`is not what came in after the end of a timer that nobody watched, when that ${how}`, async () => {
      const opened = await whileRunning();
      const { session, clock } = opened;
      await session.capture('During');
      clock.advance(START_SECONDS + late);
      await session.capture('After');
      await comeBackAfter(opened, 0);
      await session.gotToIt();
      assert.deepEqual([session.getState().phase, caughtTitles(session)], ['won', ['During']]);
    });
  }

  it('is simply waiting after “Not yet”, and does not come with a later win', async () => {
    const opened = await whileRunning();
    const { session } = opened;
    await session.capture('Buy stamps');
    await comeBackAfter(opened, LONG_AWAY);
    await session.notYet();
    session.start();
    await session.didIt();
    assert.deepEqual(caughtTitles(session), []);
  });

  it('is still known when the planner opens afresh for a new day before the question is answered', async () => {
    const opened = await whileRunning();
    const { session, clock } = opened;
    await session.capture('Buy stamps');
    await comeBackAfter(opened, LONG_AWAY);
    clock.advance(24 * 60 * 60);
    await session.beat();
    await session.gotToIt();
    assert.deepEqual(caughtTitles(session), ['Buy stamps']);
  });

  it('is only what came since when Focus was closed in between, because no note says it', async () => {
    const { session, store } = await whileRunning();
    await session.capture('Buy stamps');
    session.close();
    const { session: again } = makeSession({ store });
    await again.open();
    await again.capture('Call mum');
    await again.didIt();
    assert.deepEqual(caughtTitles(again), ['Call mum']);
  });

  describe('with an assistant', () => {
    it('is every task that was made of one thought, also when the answer comes after the win', async () => {
      const { assistant, answer } = slowAssistant();
      const { session } = await whileRunning({ tasks: [URGENT], assistant });
      await session.capture('stamps and mum');
      await session.didIt();
      assert.deepEqual(caughtTitles(session), []);
      await answer('Buy stamps', 'Call mum');
      assert.deepEqual(caughtTitles(session), ['Buy stamps', 'Call mum']);
    });

    it('is not put with the next stretch when the answer comes that late', async () => {
      const { assistant, answer } = slowAssistant();
      const { session } = await whileRunning({ tasks: [URGENT], assistant });
      await session.capture('stamps');
      await session.didIt();
      await session.keepGoing();
      await answer('Buy stamps');
      await session.didIt();
      assert.deepEqual(caughtTitles(session), []);
    });
  });

  const since: [string, (opened: Opened) => Promise<unknown>, string[]][] = [
    ['leaves out what was finished in its note since', ({ store }) => writeInNote(store, 'Buy stamps', { done: TODAY }), ['Call mum']],
    ['leaves out what was let go since', ({ session }) => session.letGo('Buy stamps'), ['Call mum']],
    [
      'has a note that was renamed since under its new title',
      async ({ session, store }) => {
        await writeInNote(store, 'Buy stamps', { title: 'Buy ten stamps' });
        await renameNote(store, 'Buy stamps', 'Ten stamps');
        await session.noteRenamed('Buy stamps', 'Ten stamps');
      },
      ['Buy ten stamps', 'Call mum'],
    ],
  ];
  for (const [what, change, titles] of since) {
    it(what, async () => {
      const opened = await whileRunning();
      const { session } = opened;
      for (const thought of ['Buy stamps', 'Call mum']) await session.capture(thought);
      await change(opened);
      await session.noteChanged('Buy stamps');
      await session.didIt();
      assert.deepEqual(caughtTitles(session), titles);
    });
  }

  for (const [when, Store] of [['', MemoryStore], [', also when the app tells of the note first', TellsFirst]] as const) {
    it(`comes back where it was when its letting go is undone${when}`, async () => {
      const store = new Store({ tasks: [URGENT], progress: OPENED_TODAY });
      const { session } = await whileRunning({ store });
      if (store instanceof TellsFirst) store.tell = (id) => session.noteChanged(id);
      for (const thought of ['Buy stamps', 'Call mum']) await session.capture(thought);
      await session.didIt();
      await session.letGo('Buy stamps');
      assert.deepEqual(caughtTitles(session), ['Call mum']);
      await session.undo();
      assert.deepEqual(caughtTitles(session), ['Buy stamps', 'Call mum']);
    });
  }
});
