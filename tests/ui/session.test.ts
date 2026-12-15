import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { AiError } from '../../src/ai/provider.ts';
import type { AiProvider } from '../../src/ai/provider.ts';
import type { Progress, Task } from '../../src/core/types.ts';
import { DEFAULT_SETTINGS } from '../../src/settings.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import { FocusSession } from '../../src/ui/session.ts';
import { TODAY, makeTask } from '../helpers.ts';

/** A clock the test moves by hand, starting at noon on `TODAY`. */
function makeClock() {
  let now = new Date(`${TODAY}T12:00:00`).getTime();
  return { now: () => new Date(now), advance: (seconds: number) => (now += seconds * 1000) };
}

const OPENED_TODAY: Progress = { timber: 0, stone: 0, lastOpened: TODAY, energy: 'normal', energyDay: TODAY, comebackPaid: true };

const sessions: FocusSession[] = [];

/** A session over the given tasks, with the notifications it sends collected for inspection. */
async function openSession(options: { tasks?: Task[]; tray?: string[]; progress?: Progress; assistant?: AiProvider | null } = {}) {
  const clock = makeClock();
  const notices: string[] = [];
  const store = new MemoryStore({
    tasks: options.tasks ?? [],
    tray: options.tray ?? [],
    progress: options.progress ?? OPENED_TODAY,
  });
  const session = new FocusSession(
    store,
    {
      now: clock.now,
      notify: (title) => notices.push(title),
      openTask: () => undefined,
      saveLook: () => undefined,
      assistant: () => options.assistant ?? null,
    },
    DEFAULT_SETTINGS.look,
  );
  sessions.push(session);
  await session.open();
  return { session, store, clock, notices };
}

// A started timer holds an interval; closing every session lets the test run end.
afterEach(() => {
  for (const session of sessions.splice(0)) session.close();
});

const URGENT = makeTask({ id: 'urgent', title: 'Urgent', due: TODAY });
const QUICK = makeTask({ id: 'quick', title: 'Quick', minutes: 5 });
const LATER = makeTask({ id: 'later', title: 'Later', minutes: 60 });

describe('opening', () => {
  it('builds a run sized by the day’s energy, warm-up first', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK, LATER] });
    assert.deepEqual(session.getState().run.map((card) => card.task.id), ['quick', 'urgent']);
    assert.equal(session.getState().status, 'One small beginning');
  });

  it('greets a return after a gap and starts the day small', async () => {
    const away: Progress = { ...OPENED_TODAY, lastOpened: '2026-12-10', energyDay: '2026-12-10' };
    const { session } = await openSession({ tasks: [URGENT, QUICK], progress: away });
    assert.equal(session.getState().status, 'Welcome back');
    assert.equal(session.getState().run.length, 1);
  });

  it('has no card when nothing is waiting', async () => {
    const { session } = await openSession();
    assert.equal(session.card, null);
  });
});

describe('a card', () => {
  it('runs its timer from the wall clock and wins at zero', async () => {
    const { session, clock, notices } = await openSession({ tasks: [URGENT] });
    session.start();
    assert.equal(session.getState().phase, 'running');

    clock.advance(120);
    session.tick();
    assert.equal(session.getState().timer?.left, 180);

    clock.advance(180);
    session.tick();
    await Promise.resolve();
    assert.equal(session.getState().phase, 'won');
    assert.deepEqual(notices, ['Time is up']);
  });

  it('pays for a start only once the work is done, and once a day', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    session.start();
    assert.equal(session.getState().progress.timber, 0);

    await session.didIt();
    assert.equal(session.getState().progress.timber, 1);
    assert.equal(session.getState().reward?.reason, 'For starting');
  });

  it('adds the comeback reward to the first win after a gap', async () => {
    const away: Progress = { ...OPENED_TODAY, lastOpened: '2026-12-10', energyDay: '2026-12-10' };
    const { session } = await openSession({ tasks: [URGENT], progress: away });
    session.start();
    await session.didIt();
    assert.equal(session.getState().progress.timber, 3);
  });

  it('finishing marks the task done, pays again and moves on', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
    session.start();
    await session.didIt();
    await session.finish(null, 'Sent it.');

    const saved = (await store.loadTasks()).find((task) => task.id === 'quick');
    assert.equal(saved?.done, TODAY);
    assert.equal(saved?.pickUp, 'Sent it.');
    assert.equal(session.getState().progress.timber, 3);
    assert.equal(session.card?.task.id, 'urgent');
  });

  it('keeping a card leaves it open and saves where to pick it up', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    session.start();
    await session.didIt();
    await session.keep(null, 'Stopped at page two.');

    const saved = (await store.loadTasks())[0];
    assert.equal(saved?.done, null);
    assert.equal(saved?.pickUp, 'Stopped at page two.');
    assert.equal(session.card, null);
  });
});

describe('another', () => {
  it('counts one deferral and offers a task that is not already in the run', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK, LATER] });
    await session.another();
    assert.equal(session.card?.task.id, 'later');
    const passed = (await store.loadTasks()).find((task) => task.id === 'quick');
    assert.equal(passed?.deferrals, 1);
  });
});

describe('stuck', () => {
  it('“scared” turns the card into a two-minute look and marks the task as dreaded', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    await session.stuck('scared');
    assert.equal(session.card?.seconds, 120);
    assert.match(session.card?.step ?? '', /Only look/);
    assert.equal((await store.loadTasks())[0]?.flaggedDread, true);
  });

  it('“no energy” lowers the day’s energy', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    await session.stuck('noEnergy');
    assert.equal(session.getState().progress.energy, 'low');
  });

  it('keeps the built-in answer when the assistant fails', async () => {
    const failing: AiProvider = { id: 'local', complete: () => Promise.reject(new AiError('offline')) };
    const { session } = await openSession({ tasks: [URGENT], assistant: failing });
    await session.stuck('tooBig');
    assert.match(session.card?.step ?? '', /name the first part/);
  });
});

describe('the tray', () => {
  it('catches a thought without creating a task', async () => {
    const { session, store } = await openSession();
    await session.capture('  call the vet  ');
    assert.deepEqual(await store.loadTray(), ['call the vet']);
    assert.equal(session.getState().tasks.length, 0);
  });

  it('makes a task from a thought and gives an empty day its first card', async () => {
    const { session, store } = await openSession({ tray: ['Call the vet'] });
    await session.makeTask('Call the vet');
    assert.deepEqual(await store.loadTray(), []);
    assert.equal(session.card?.task.title, 'Call the vet');
  });

  it('sorts the tray with the assistant, then empties it', async () => {
    const reply = JSON.stringify([{ title: 'Call the vet', step: 'Find the number.', minutes: 10 }]);
    const assistant: AiProvider = { id: 'local', complete: () => Promise.resolve(reply) };
    const { session, store } = await openSession({ tray: ['vet!!'], assistant });
    await session.sortTray();
    assert.deepEqual(await store.loadTray(), []);
    assert.equal(session.getState().tasks[0]?.step, 'Find the number.');
  });

  it('keeps every thought when sorting fails, and says why', async () => {
    const assistant: AiProvider = { id: 'local', complete: () => Promise.reject(new AiError('No key is set.')) };
    const { session, store } = await openSession({ tray: ['vet!!'], assistant });
    await session.sortTray();
    assert.deepEqual(await store.loadTray(), ['vet!!']);
    assert.equal(session.getState().problem, 'No key is set.');
  });
});
