import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { rewardForKeepingGoing, rewardForStart } from '../../src/core/rewards.ts';
import { FIRST_TIMER_SECONDS } from '../../src/core/run.ts';
import { KEEP_GOING_SECONDS, newSavedTimer } from '../../src/core/timer.ts';
import type { Task } from '../../src/core/types.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY, makeTask } from '../helpers.ts';
import {
  LATER,
  NOON,
  OPENED_TODAY,
  PACKING,
  QUICK,
  SlowTimer,
  URGENT,
  makeSession,
  minutesBeforeNoon,
  noteOf,
  openSession,
  renameNote,
  runIds,
  settle,
  writeInNote,
} from './sessions.ts';

const GRACE_SECONDS = 10 * 60;

/** A five-minute start on the urgent task, made this many minutes before noon. */
const startedAgo = (minutes: number) =>
  newSavedTimer('urgent', 'start', minutesBeforeNoon(minutes), FIRST_TIMER_SECONDS, rewardForStart(URGENT, TODAY));

describe('the saved timer', () => {
  it('is written at Start with its step, its real start and end, its length, its kind and the reward it may pay', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    session.start();
    const { session: name, ...saved } = (await store.loadTimer())!;
    assert.ok(name);
    assert.deepEqual(saved, {
      task: 'urgent',
      step: 'Open the file.',
      kind: 'start',
      startedAt: NOON.toISOString(),
      endsAt: new Date(NOON.getTime() + FIRST_TIMER_SECONDS * 1000).toISOString(),
      seconds: FIRST_TIMER_SECONDS,
      reward: { timber: 1, stone: 0, reason: 'For starting' },
    });
  });

  it('is written at Keep going too, as a timer of its own', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    session.start();
    const first = await store.loadTimer();
    await session.didIt();
    await session.keepGoing();
    const second = await store.loadTimer();
    assert.equal(second?.kind, 'keep-going');
    assert.equal(second?.seconds, KEEP_GOING_SECONDS);
    assert.notEqual(second?.session, first?.session);
  });

  it('is removed when it ends in a win, and is not picked up again', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    session.start();
    await session.didIt();
    assert.equal(await store.loadTimer(), null);
    await session.keep(null, '');
    await session.open();
    assert.equal(session.getState().phase, 'card');
    assert.equal((await store.loadProgress()).timber, 1);
  });

  it('pays even when “I did it” comes before it has been written', async () => {
    const { session } = await openSession({ store: new SlowTimer({ tasks: [URGENT], progress: OPENED_TODAY }) });
    session.start();
    await session.didIt();
    assert.equal(session.getState().progress.timber, 1);
  });

  const waysOut: [string, (session: FocusSession) => Promise<void> | void, number][] = [
    ['put away', (session) => session.notToday(), 0],
    ['finished another way', (session) => session.alreadyDone(), 2],
    ['switched from', (session) => session.another(), 0],
    ['made smaller', (session) => session.stuck('tooBig'), 0],
    ['let go', (session) => session.letGo('quick'), 0],
  ];
  for (const [how, leave, timber] of waysOut) {
    it(`is removed when its card is ${how}, and its start is not paid`, async () => {
      const { session, store } = await openSession({ tasks: [URGENT, QUICK, LATER] });
      session.start();
      await leave(session);
      await settle();
      assert.equal(await store.loadTimer(), null);
      assert.equal(session.getState().timer, null);
      assert.equal(session.getState().phase, 'card');
      assert.equal(session.getState().progress.timber, timber);
    });
  }

  it('resumes on opening with the time that is really left, on its own card', async () => {
    const timer = newSavedTimer('urgent', 'keep-going', minutesBeforeNoon(10), KEEP_GOING_SECONDS, rewardForKeepingGoing());
    const { session, notices } = await openSession({ tasks: [URGENT, QUICK], timer });
    assert.equal(session.getState().phase, 'running');
    assert.deepEqual(session.getState().timer, { total: KEEP_GOING_SECONDS, left: 15 * 60, kind: 'keep-going' });
    assert.deepEqual(runIds(session), ['urgent', 'quick']);
    assert.deepEqual(notices, []);
  });

  it('goes on counting after it resumes, and pays when it ends in a win', async () => {
    const { session, clock } = await openSession({ tasks: [URGENT], timer: startedAgo(2) });
    clock.advance(60);
    session.tick();
    assert.equal(session.getState().timer?.left, 120);
    await session.didIt();
    assert.equal(session.getState().progress.timber, 1);
  });

  it('is a win when it is found only just ended, as if it had been watched to zero', async () => {
    const { session, notices } = await openSession({ tasks: [URGENT], timer: startedAgo(8) });
    await settle();
    assert.equal(session.getState().phase, 'won');
    assert.equal(session.getState().progress.timber, 1);
    assert.deepEqual(notices, ['Time is up']);
  });

  it('is forgotten without a word when its task is done', async () => {
    const { session, store, notices } = await openSession({ tasks: [QUICK, { ...URGENT, done: TODAY }], timer: startedAgo(60) });
    assert.deepEqual([session.getState().phase, session.card?.task.id], ['card', 'quick']);
    assert.equal(await store.loadTimer(), null);
    assert.deepEqual(notices, []);
  });

  it('is forgotten as well when its task was finished for this time since, and not when that was before the start', async () => {
    const doneAt = async (time: string) => {
      const task = { ...URGENT, comesBack: 'every day', lastDone: `${TODAY}T${time}`, reviewOn: null };
      const { session, store } = await openSession({ tasks: [task], timer: startedAgo(2) });
      return [session.getState().phase, (await store.loadTimer())?.task];
    };
    assert.deepEqual(await doneAt('11:59:00'), ['card', undefined]);
    assert.deepEqual(await doneAt('08:14:00'), ['running', 'urgent']);
  });

  it('is left alone when its task is not there, since that note may still be on its way from another device', async () => {
    const { session, store } = await openSession({ tasks: [QUICK], timer: startedAgo(2) });
    assert.equal(session.getState().phase, 'card');
    assert.equal((await store.loadTimer())?.task, 'urgent');
  });

  it('pays also when it could not be written', async () => {
    const store = new MemoryStore({ tasks: [URGENT], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    store.saveTimer = () => Promise.reject(new Error('The file is locked.'));
    session.start();
    await session.didIt();
    assert.equal((await store.loadProgress()).timber, 1);
  });

  describe('of a start that was given up', () => {
    const givingUp: [string, (session: FocusSession) => Promise<void>][] = [
      ['asking for help', (session) => session.stuck('tooBig')],
      ['switching to another card and back', async (session) => {
        await session.another();
        session.showCard('urgent');
      }],
    ];
    for (const [how, giveUp] of givingUp) {
      it(`still pays, once, when the task is started again that day after ${how}`, async () => {
        const { session, store } = await openSession({ tasks: [URGENT, QUICK, LATER] });
        session.showCard('urgent');
        session.start();
        await giveUp(session);
        session.start();
        await session.didIt();
        await session.keep(null, '');
        session.showCard('urgent');
        session.start();
        await session.didIt();
        assert.equal((await store.loadProgress()).timber, 1);
      });
    }
  });

  it('pays its reward once, however many views of the same notes saw it running', async () => {
    const first = await openSession({ tasks: [URGENT], timer: startedAgo(2) });
    const second = await openSession({ store: first.store });
    await first.session.didIt();
    await second.session.didIt();
    assert.equal((await first.store.loadProgress()).timber, 1);
    assert.equal(second.session.getState().reward, null);
  });

  it('leaves a timer from another device alone when that has taken its place, and takes no reward for it', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
    session.start();
    const fromElsewhere = startedAgo(1);
    await store.saveTimer(fromElsewhere);
    await renameNote(store, 'quick', 'Quick call');
    await session.noteRenamed('quick', 'Quick call');
    await settle();
    assert.deepEqual(await store.loadTimer(), fromElsewhere);
    await session.didIt();
    assert.equal(session.getState().phase, 'won');
    assert.equal(session.getState().progress.timber, 0);
    assert.deepEqual(await store.loadTimer(), fromElsewhere);
  });
});

describe('“Did you get to it?”', () => {
  const dread = makeTask({ id: 'dread', title: 'Dread', due: TODAY, flaggedDread: true });

  /** A session whose five-minute timer was found an hour after it ended. */
  async function foundLongEnded(tasks = [URGENT]) {
    const opened = await openSession({ tasks });
    opened.session.start();
    opened.clock.advance(FIRST_TIMER_SECONDS + 60 * 60);
    opened.session.tick();
    return opened;
  }

  it('is asked when the timer is found long ended, and nothing is celebrated or paid yet', async () => {
    const { session, store, notices } = await foundLongEnded();
    const { phase, timer, asked, progress } = session.getState();
    assert.deepEqual([phase, timer], ['asked', null]);
    assert.deepEqual(asked, { kind: 'start', step: 'Open the file.', line: 'You started this 65 minutes ago.' });
    assert.equal(progress.timber, 0);
    assert.deepEqual(notices, []);
    assert.notEqual(await store.loadTimer(), null);
  });

  it('is not asked about a timer that was watched to zero, or found just after', async () => {
    for (const [late, phase] of [[GRACE_SECONDS, 'won'], [GRACE_SECONDS + 1, 'asked']] as const) {
      const { session, clock } = await openSession({ tasks: [URGENT] });
      session.start();
      clock.advance(FIRST_TIMER_SECONDS + late);
      session.tick();
      await settle();
      assert.equal(session.getState().phase, phase);
    }
  });

  for (const [minutes, line] of [
    [32, 'You started this 32 minutes ago.'],
    [180, 'You started this earlier.'],
  ] as const) {
    it(`is asked on opening, and says “${line}” ${minutes} minutes after the start`, async () => {
      const { session } = await openSession({ tasks: [URGENT, QUICK], timer: startedAgo(minutes) });
      assert.equal(session.getState().asked?.line, line);
      assert.equal(session.card?.task.id, 'urgent');
    });
  }

  const steps: [string, Task, (session: FocusSession, store: MemoryStore) => Promise<unknown>, string][] = [
    ['was only a look', dread, async (session) => session.start(), 'Only look. Open the file.'],
    [
      'was made smaller',
      PACKING,
      async (session) => {
        await session.stuck('tooBig');
        session.start();
      },
      'Open it and name the first part out loud. Nothing more.',
    ],
    [
      'has been ticked in the note since',
      PACKING,
      async (session, store) => {
        session.start();
        await writeInNote(store, 'packing', { miniTasks: PACKING.miniTasks.map(({ text }) => ({ text, done: text !== 'Weigh the bag' })) });
      },
      'Fold the shirts',
    ],
  ];
  for (const [what, task, begin, step] of steps) {
    it(`names the step the timer was started on when that ${what}, and the card says another`, async () => {
      const { session, store } = await openSession({ tasks: [task] });
      await begin(session, store);
      session.close();
      const later = makeSession({ store });
      later.clock.advance(3 * 60 * 60);
      await later.session.open();
      assert.equal(later.session.getState().asked?.step, step);
      assert.notEqual(later.session.card?.step, step);
    });
  }

  it('is asked again on a new day, and when the notes are read again', async () => {
    const { session, clock } = await foundLongEnded();
    await session.open();
    assert.equal(session.getState().phase, 'asked');
    clock.advance(24 * 60 * 60);
    await session.beat();
    assert.equal(session.getState().asked?.line, 'You started this earlier.');
  });

  it('“I did” pays the start and shows the win screen', async () => {
    const { session, store } = await foundLongEnded();
    await session.gotToIt();
    assert.equal(session.getState().phase, 'won');
    assert.equal(session.getState().asked, null);
    assert.equal(session.getState().reward?.reason, 'For starting');
    assert.equal(await store.loadTimer(), null);
  });

  it('“Not yet” puts the card back to waiting, with nothing said and nothing paid', async () => {
    const { session, store } = await foundLongEnded();
    await session.notYet();
    const { phase, asked, status, progress } = session.getState();
    assert.deepEqual({ phase, asked, status }, { phase: 'card', asked: null, status: 'Ready when you are' });
    assert.equal(progress.timber, 0);
    assert.equal(await store.loadTimer(), null);
  });

  it('asks about a Keep going timer in the same way, and yes pays for keeping going', async () => {
    const { session, clock } = await openSession({ tasks: [URGENT] });
    session.start();
    await session.didIt();
    await session.keepGoing();
    clock.advance(KEEP_GOING_SECONDS + 20 * 60);
    session.tick();
    assert.deepEqual(session.getState().asked, { kind: 'keep-going', step: 'Open the file.', line: 'You started this 45 minutes ago.' });
    await session.gotToIt();
    assert.equal(session.getState().reward?.reason, 'For keeping going');
  });

  it('has no answers while it is not asked', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    session.start();
    await session.gotToIt();
    await session.notYet();
    assert.equal(session.getState().phase, 'running');
  });

  it('leaves Start without effect, so the reward in question is not thrown away unanswered', async () => {
    const { session, store } = await foundLongEnded();
    session.start();
    assert.equal((await noteOf(store, 'urgent')).starts, 1);
    await session.gotToIt();
    assert.equal(session.getState().progress.timber, 1);
  });

  it('stays while a thought is caught', async () => {
    const { session } = await foundLongEnded();
    await session.capture('Call Sam');
    assert.equal(session.getState().phase, 'asked');
    assert.equal(session.card?.task.id, 'urgent');
  });

  const otherAnswers: [string, (session: FocusSession) => Promise<void>, number][] = [
    ['“Another”', (session) => session.another(), 0],
    ['“Not today”', (session) => session.notToday(), 0],
    ['“I’m stuck”', (session) => session.stuck('tooBig'), 0],
    ['“Already done”', (session) => session.alreadyDone(), 2],
  ];
  for (const [what, press, timber] of otherAnswers) {
    it(`takes ${what} for a “not yet”`, async () => {
      const { session, store } = await foundLongEnded([dread, URGENT, LATER]);
      await press(session);
      assert.equal(session.getState().phase, 'card');
      assert.equal(session.getState().asked, null);
      assert.equal(session.getState().progress.timber, timber);
      assert.equal(await store.loadTimer(), null);
    });
  }
});
