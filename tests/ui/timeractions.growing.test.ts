import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { MemoryStore } from '../../src/store/memory.ts';
import { TODAY } from '../helpers.ts';
import {
  KEEP_GOING_SECONDS,
  OPENED_TODAY,
  QUICK,
  START_SECONDS,
  StubbornStore,
  URGENT,
  onWinScreen,
  openSession,
  settle,
  writeInNote,
} from './sessions.ts';
import type { SessionOptions } from './sessions.ts';

const AN_HOUR = 60 * 60;

/** A session that keeps going on its first card, and lets time go by. */
async function inStretch(options: SessionOptions = {}) {
  const opened = await onWinScreen({ tasks: [URGENT, QUICK], ...options });
  const { session, clock } = opened;
  await session.keepGoing();
  assert.equal(session.running?.task, 'quick');
  const pass = async (seconds: number) => {
    clock.advance(seconds);
    session.tick();
    await settle();
  };
  return { ...opened, pass };
}

type InStretch = Awaited<ReturnType<typeof inStretch>>;

/** Has the task finished in its note, while the timer runs on. */
async function finishInNote({ session, store }: InStretch) {
  await writeInNote(store, 'quick', { done: TODAY });
  await session.noteChanged('quick');
}

/** How long “Keep going” has come to run, and how many in a row ran out or, below zero, were given up. */
async function learnedIn(store: MemoryStore) {
  const { keepGoing, keepGoingInARow } = await store.loadProgress();
  return [keepGoing, keepGoingInARow];
}

describe('a stretch of “Keep going”', () => {
  const ends: [string, (stretch: InStretch) => unknown, number][] = [
    ['ran out while it was watched', ({ pass }) => pass(KEEP_GOING_SECONDS), 1],
    ['ran out unseen, and “I did”', async ({ session, pass }) => {
      await pass(KEEP_GOING_SECONDS + AN_HOUR);
      await session.gotToIt();
    }, 1],
    ['ran out unseen, and “Not yet”', async ({ session, pass }) => {
      await pass(KEEP_GOING_SECONDS + AN_HOUR);
      await session.notYet();
    }, -1],
    ['was left by “I’m stuck”', ({ session }) => session.stuck('tooBig'), -1],
    ['was left by “Another”', ({ session }) => session.another(), -1],
    ['was left by “Not today”', ({ session }) => session.notToday(), -1],
    ['ended with “I did it” before its time', ({ session }) => session.didIt(), 0],
    ['ended as its task was finished', ({ session }) => session.alreadyDone(), 0],
    ['was left after its task was finished in the note', async (stretch) => {
      await finishInNote(stretch);
      await stretch.session.another();
    }, 0],
    ['ran out after its task was finished in the note', async (stretch) => {
      await finishInNote(stretch);
      await stretch.pass(KEEP_GOING_SECONDS);
    }, 0],
    ['ran out unseen, its task finished in the note, and “I did”', async (stretch) => {
      await finishInNote(stretch);
      await stretch.pass(KEEP_GOING_SECONDS + AN_HOUR);
      await stretch.session.gotToIt();
    }, 0],
    ['ended as its task was let go', ({ session }) => session.letGo('quick'), 0],
  ];
  for (const [how, end, inARow] of ends) {
    it(`that ${how} makes it ${inARow} in a row`, async () => {
      const stretch = await inStretch();
      await end(stretch);
      await settle();
      assert.deepEqual(await learnedIn(stretch.store), [10, inARow]);
    });
  }

  it('is two minutes longer after three that ran out, and the key says so at once', async () => {
    const { session, pass } = await inStretch();
    for (const minutes of [10, 10, 12]) {
      await pass(KEEP_GOING_SECONDS);
      assert.equal(session.keepGoingMinutes, minutes);
      await session.keepGoing();
    }
    assert.equal(session.getState().timer?.total, 12 * 60);
  });

  it('counts once, also when two views see it end in the same moment', async () => {
    const { store, pass } = await inStretch();
    const other = await openSession({ store });
    other.clock.advance(KEEP_GOING_SECONDS);
    other.session.tick();
    await pass(KEEP_GOING_SECONDS);
    assert.deepEqual(await learnedIn(store), [10, 1]);
  });

  it('goes by what the other device has learned meanwhile', async () => {
    const { session, store, pass } = await inStretch();
    await store.changeProgress((progress) => ({ ...progress, keepGoing: 20, keepGoingInARow: 2 }));
    await pass(KEEP_GOING_SECONDS);
    assert.equal(session.keepGoingMinutes, 22);
  });

  it('is as long as the person has set, and then nothing is learned', async () => {
    const { session, store, plugin, pass } = await inStretch();
    plugin.keepGoingMinutes = 45;
    await pass(KEEP_GOING_SECONDS);
    await session.keepGoing();
    assert.equal(session.getState().timer?.total, 45 * 60);
    await session.another();
    assert.deepEqual(await learnedIn(store), [10, 0]);
  });

  it('says nothing when what was learned cannot be saved', async () => {
    const store = new StubbornStore({ tasks: [URGENT, QUICK], progress: OPENED_TODAY });
    const { session } = await inStretch({ store });
    store.refusing = true;
    await session.another();
    await settle();
    assert.equal(session.getState().problem, null);
  });
});

it('Start says nothing about how long somebody can keep going', async () => {
  const { session, store, clock } = await openSession({ tasks: [URGENT, QUICK] });
  session.start();
  clock.advance(START_SECONDS);
  session.tick();
  await settle();
  await session.keep(null, '');
  session.start();
  await session.another();
  assert.deepEqual(await learnedIn(store), [10, 0]);
});
