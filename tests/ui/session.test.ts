import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { AiError } from '../../src/ai/provider.ts';
import type { AiProvider } from '../../src/ai/provider.ts';
import { rewardForKeepingGoing, rewardForStart } from '../../src/core/rewards.ts';
import { FIRST_TIMER_SECONDS } from '../../src/core/run.ts';
import { KEEP_GOING_SECONDS, newSavedTimer } from '../../src/core/timer.ts';
import type { SavedTimer } from '../../src/core/timer.ts';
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

interface SessionOptions {
  tasks?: Task[];
  tray?: string[];
  progress?: Progress;
  assistant?: AiProvider | null;
  /** A timer already in the store, as an earlier opening or the other device left it. */
  timer?: SavedTimer;
  /** A store to open over in place of a new one, for a second view of the same notes. */
  store?: MemoryStore;
  /** What the host does when told a timer started; by default it only notes the seconds. */
  timerStarted?: (seconds: number) => void;
}

/** A session over the given tasks, with the notifications it sends and the hand-offs it makes collected for inspection. */
async function openSession(options: SessionOptions = {}) {
  const clock = makeClock();
  const notices: string[] = [];
  const handoffs: number[] = [];
  const store =
    options.store ??
    new MemoryStore({
      tasks: options.tasks ?? [],
      tray: options.tray ?? [],
      progress: options.progress ?? OPENED_TODAY,
      ...(options.timer && { timer: options.timer }),
    });
  const session = new FocusSession(
    store,
    {
      now: clock.now,
      notify: (title) => notices.push(title),
      openTask: () => undefined,
      openNote: () => undefined,
      saveLook: () => undefined,
      assistant: () => options.assistant ?? null,
      timerStarted: options.timerStarted ?? ((seconds) => handoffs.push(seconds)),
    },
    DEFAULT_SETTINGS.look,
  );
  sessions.push(session);
  await session.open();
  return { session, store, clock, notices, handoffs };
}

/** Lets everything a tick or a key press set going finish: saving, paying, the next screen. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

/** A store that takes a moment to write the timer, as a vault does, so the order of things can be tested. */
class SlowToSaveTimer extends MemoryStore {
  override async saveTimer(timer: SavedTimer): Promise<void> {
    await settle();
    await super.saveTimer(timer);
  }
}

/** The instant the test clock starts at, and instants a number of minutes before it. */
const NOON = new Date(`${TODAY}T12:00:00`);
const minutesBeforeNoon = (minutes: number) => new Date(NOON.getTime() - minutes * 60 * 1000);

const GRACE_SECONDS = 10 * 60;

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
    await settle();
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

describe('leaving a card without a timer', () => {
  it('“already done” finishes the task, pays for finishing and moves on', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
    await session.alreadyDone();
    assert.equal((await store.loadTasks()).find((task) => task.id === 'quick')?.done, TODAY);
    assert.equal(session.getState().progress.timber, 2);
    assert.equal(session.card?.task.id, 'urgent');
  });

  it('“not today” puts the task away until tomorrow and takes its card out of the run', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
    await session.notToday();
    const put = (await store.loadTasks()).find((task) => task.id === 'quick');
    assert.equal(put?.reviewOn, '2026-12-16');
    assert.equal(put?.deferrals, 1);
    assert.deepEqual(session.getState().run.map((card) => card.task.id), ['urgent']);
    assert.equal(session.getState().status, 'Back tomorrow');
  });

  it('“not today” can be undone, restoring the task and the run exactly', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
    await session.notToday();
    assert.equal(session.getState().canUndo, true);
    await session.undoNotToday();
    const restored = (await store.loadTasks()).find((task) => task.id === 'quick');
    assert.equal(restored?.reviewOn, null);
    assert.equal(restored?.deferrals, 0);
    assert.deepEqual(session.getState().run.map((card) => card.task.id), ['quick', 'urgent']);
    assert.equal(session.getState().canUndo, false);
  });

  it('the chance to undo ends with the next action', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK] });
    await session.notToday();
    session.start();
    assert.equal(session.getState().canUndo, false);
  });

  it('withdraws Undo as soon as the status line says something else, so it never stands beside an unrelated status', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
    await session.notToday();
    await session.capture('Buy stamps');
    assert.equal(session.getState().status, 'Saved. It is in today’s run.');
    assert.equal(session.getState().canUndo, false);

    // The offer is gone, so a late press takes nothing back.
    await session.undoNotToday();
    assert.equal((await store.loadTasks()).find((task) => task.id === 'quick')?.reviewOn, '2026-12-16');
  });

  it('withdraws Undo once the run or a task has changed, so an older run is never put back over newer work', async () => {
    const waiting = makeTask({ id: 'held', title: 'Held', reviewOn: '2026-12-20' });
    const dreaded = makeTask({ id: 'dreaded', title: 'Dreaded', due: TODAY, flaggedDread: true });

    const brought = await openSession({ tasks: [URGENT, QUICK, waiting] });
    await brought.session.notToday();
    await brought.session.bringToday(waiting);
    assert.equal(brought.session.getState().canUndo, false);
    await brought.session.undoNotToday();
    assert.deepEqual(brought.session.getState().run.map((card) => card.task.id), ['urgent', 'held']);

    const resized = await openSession({ tasks: [URGENT, QUICK, LATER] });
    await resized.session.notToday();
    await resized.session.setEnergy('low');
    assert.equal(resized.session.getState().canUndo, false);
    await resized.session.undoNotToday();
    assert.equal(resized.session.getState().run.length, 1);

    const rated = await openSession({ tasks: [dreaded, QUICK] });
    await rated.session.notToday();
    await rated.session.expect(8);
    assert.equal(rated.session.getState().canUndo, false);
  });

  it('keeps Undo while the status line still announces the “not today” it belongs to', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK] });
    await session.notToday();
    session.openSheet('capture');
    session.closeSheet();
    assert.equal(session.getState().status, 'Back tomorrow');
    assert.equal(session.getState().canUndo, true);
  });
});

describe('tasks that arrive during the day', () => {
  it('tops the run up to the size the day’s energy allows, without moving the card on screen', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    assert.equal(session.getState().run.length, 1);
    await session.capture('Call the vet');
    assert.deepEqual(session.getState().run.map((card) => card.task.title), ['Urgent', 'Call the vet']);
    assert.equal(session.card?.task.id, 'urgent');
    assert.equal(session.getState().status, 'Saved. It is in today’s run.');
  });

  it('brings a put-away task into today when asked, clearing its review date', async () => {
    const away = makeTask({ id: 'away', title: 'Away', reviewOn: '2026-12-20' });
    const { session, store } = await openSession({ tasks: [URGENT, away] });
    await session.bringToday(away);
    assert.deepEqual(session.getState().run.map((card) => card.task.id), ['urgent', 'away']);
    assert.equal((await store.loadTasks()).find((task) => task.id === 'away')?.reviewOn, null);
  });
});

describe('staying steady', () => {
  it('does not rebuild the run while a timer is running', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    session.start();
    await store.createTask({ title: 'Something new', due: TODAY }, TODAY);
    await session.open();
    assert.equal(session.getState().phase, 'running');
    assert.equal(session.getState().run.length, 1);
  });

  it('starts a fresh day when the date changes while the tab is open', async () => {
    const { session, clock } = await openSession({ tasks: [URGENT] });
    await session.rollOver();
    assert.equal(session.getState().today, TODAY);

    clock.advance(24 * 60 * 60);
    await session.rollOver();
    assert.equal(session.getState().today, '2026-12-16');
  });
});

describe('appointments', () => {
  it('adds one for today with the time padded', async () => {
    const { session, store } = await openSession();
    assert.equal(await session.addAppointment('9:05', ' Dentist '), true);
    assert.deepEqual(await store.loadAppointments(TODAY), [{ day: TODAY, time: '09:05', title: 'Dentist' }]);
  });

  it('refuses a time that is not a time, or an empty title', async () => {
    const { session } = await openSession();
    assert.equal(await session.addAppointment('later', 'Dentist'), false);
    assert.equal(await session.addAppointment('09:05', '  '), false);
    assert.deepEqual(session.getState().appointments, []);
  });
});

describe('another', () => {
  it('offers a task that is not already in the run, without counting the switch as avoidance', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK, LATER] });
    await session.another();
    assert.equal(session.card?.task.id, 'later');
    const passed = (await store.loadTasks()).find((task) => task.id === 'quick');
    assert.equal(passed?.deferrals, 0);
  });

  it('moves the card behind the ones still to come when nothing outside the run is left', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK] });
    await session.another();
    assert.deepEqual(session.getState().run.map((card) => card.task.id), ['urgent', 'quick']);
    assert.equal(session.card?.task.id, 'urgent');
  });

  it('changes nothing and counts nothing when there is nothing to switch to', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    await session.another();
    assert.equal(session.card?.task.id, 'urgent');
    assert.equal((await store.loadTasks())[0]?.deferrals, 0);
    assert.equal(session.getState().status, 'Nothing else is waiting');
  });

  it('never brings back a card that was already finished', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK] });
    await session.alreadyDone();
    await session.another();
    assert.equal(session.card?.task.id, 'urgent');
  });

  it('says beforehand whether there is a different card to show, so the key is drawn only when it can act', async () => {
    const alone = await openSession({ tasks: [URGENT] });
    assert.equal(alone.session.canSwitch, false);

    const twoInRun = await openSession({ tasks: [URGENT, QUICK] });
    assert.equal(twoInRun.session.canSwitch, true);
    await twoInRun.session.alreadyDone();
    assert.equal(twoInRun.session.canSwitch, false);

    const oneOutside = await openSession({ tasks: [URGENT, QUICK], progress: { ...OPENED_TODAY, energy: 'low' } });
    assert.equal(oneOutside.session.canSwitch, true);
    await oneOutside.session.another();
    // The only other task was just passed over, and is not offered straight back.
    assert.equal(oneOutside.session.canSwitch, false);

    const nothing = await openSession();
    assert.equal(nothing.session.canSwitch, false);
  });
});

describe('choosing a later card of the run', () => {
  const STRONG: Progress = { ...OPENED_TODAY, energy: 'strong' };
  const runIds = (session: FocusSession) => session.getState().run.map((card) => card.task.id);

  it('brings it to the front and keeps the cards it passed ahead of it, in their order', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK, LATER], progress: STRONG });
    assert.deepEqual(runIds(session), ['quick', 'urgent', 'later']);

    session.show(2);
    assert.deepEqual(runIds(session), ['later', 'quick', 'urgent']);
    assert.equal(session.getState().position, 0);
    assert.equal(session.card?.task.id, 'later');

    // The cards that were jumped over were never started, and are still offered today.
    await session.alreadyDone();
    assert.equal(session.card?.task.id, 'quick');
  });

  it('leaves the cards already dealt with where they are', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK, LATER], progress: STRONG });
    await session.alreadyDone();

    session.show(2);
    assert.deepEqual(runIds(session), ['quick', 'later', 'urgent']);
    assert.equal(session.getState().position, 1);

    session.show(0);
    assert.deepEqual(runIds(session), ['quick', 'later', 'urgent']);
    assert.equal(session.card?.task.id, 'later');
  });
});

describe('a key that stays beside its own panel', () => {
  it('opens the panel, and closes it when pressed again', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    session.toggleSheet('capture');
    assert.equal(session.getState().sheet, 'capture');
    session.toggleSheet('capture');
    assert.equal(session.getState().sheet, null);
  });

  it('goes straight to its own panel when the other one is open', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    session.toggleSheet('capture');
    session.toggleSheet('stuck');
    assert.equal(session.getState().sheet, 'stuck');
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

describe('capture', () => {
  it('makes the first thought of an empty day the first card, so capture is never a dead end', async () => {
    const { session, store } = await openSession();
    await session.capture('  call the vet  ');
    assert.equal(session.card?.task.title, 'call the vet');
    assert.equal(session.card?.step, 'Find the number for the vet. You can stop there.');
    assert.deepEqual(await store.loadTray(), []);
    assert.equal(session.getState().status, 'Your first card');
  });

  it('is just as true the third time: every thought becomes a task and the card stays put', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    await session.capture('one');
    await session.capture('two');
    await session.capture('three');
    assert.equal(session.getState().tasks.length, 4);
    assert.equal(session.card?.task.id, 'urgent');
    assert.equal(session.getState().status, 'Saved. 2 put away.');
  });

  it('does not call an older task “your first card” when a thought is caught after every card was put off', async () => {
    const { session } = await openSession({ tasks: [URGENT, LATER], progress: { ...OPENED_TODAY, energy: 'low' } });
    await session.notToday();
    assert.deepEqual(session.getState().run, []);

    await session.capture('Buy stamps');
    assert.equal(session.card?.task.id, 'later');
    assert.equal(session.getState().status, 'Saved. 2 put away.');
  });

  it('remembers the note a thought was sent from', async () => {
    const { session } = await openSession();
    await session.capture('Check the lease', 'Projects/Flat.md');
    assert.equal(session.card?.task.source, 'Projects/Flat.md');
  });

  it('uses the assistant for the first step when one is set up, and falls back to the thought as written', async () => {
    const reply = JSON.stringify([{ title: 'Call the vet', step: 'Find the number.', minutes: 10 }]);
    const helpful: AiProvider = { id: 'local', complete: () => Promise.resolve(reply) };
    const first = await openSession({ assistant: helpful });
    await first.session.capture('vet!!');
    assert.equal(first.session.card?.step, 'Find the number.');

    const failing: AiProvider = { id: 'local', complete: () => Promise.reject(new AiError('offline')) };
    const second = await openSession({ assistant: failing });
    await second.session.capture('Call the vet');
    assert.equal(second.session.card?.task.title, 'Call the vet');
  });
});

describe('the tray', () => {
  it('is swept into tasks on opening, for thoughts added from outside the app', async () => {
    const { session, store } = await openSession({ tray: ['Call the vet', 'Renew the gym'] });
    assert.deepEqual(await store.loadTray(), []);
    assert.deepEqual(session.getState().tasks.map((task) => task.title), ['Call the vet', 'Renew the gym']);
    assert.notEqual(session.card, null);
  });

  it('keeps every thought when the assistant fails while sorting, and says why', async () => {
    const assistant: AiProvider = { id: 'local', complete: () => Promise.reject(new AiError('No key is set.')) };
    const { session, store } = await openSession({ tray: ['vet!!'], assistant });
    assert.deepEqual(await store.loadTray(), ['vet!!']);
    assert.equal(session.getState().problem, 'No key is set.');
  });

  it('turns one thought into a task on request', async () => {
    const assistant: AiProvider = { id: 'local', complete: () => Promise.reject(new AiError('offline')) };
    const { session, store } = await openSession({ tray: ['Call the vet'], assistant });
    await session.makeTask('Call the vet');
    assert.deepEqual(await store.loadTray(), []);
    assert.equal(session.card?.task.title, 'Call the vet');
  });
});

describe('editing a card', () => {
  it('changes the title, step, due date and estimate, and keeps blanks as they were', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    await session.edit({ title: 'Really urgent', step: '', due: '2026-12-20', minutes: 40 });
    const saved = (await store.loadTasks())[0];
    assert.equal(saved?.title, 'Really urgent');
    assert.equal(saved?.step, 'Open the file.');
    assert.equal(saved?.due, '2026-12-20');
    assert.equal(saved?.minutes, 40);
    assert.equal(session.card?.task.title, 'Really urgent');
  });

  it('clears the due date when it is left blank', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    await session.edit({ title: 'Urgent', step: 'Open the file.', due: '', minutes: 25 });
    assert.equal((await store.loadTasks())[0]?.due, null);
  });

  it('does not go on saying “Made smaller” once the card shows the saved step again', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    await session.stuck('tooBig');
    assert.equal(session.getState().status, 'Made smaller');
    assert.notEqual(session.card?.step, 'Open the file.');

    await session.edit({ title: 'Urgent', step: 'Open the file.', due: TODAY, minutes: 25 });
    assert.equal(session.card?.step, 'Open the file.');
    assert.equal(session.getState().status, 'Card changed');
  });
});

describe('keep going', () => {
  /** A session on the win screen of its one card, the first start already paid. */
  async function onWinScreen() {
    const opened = await openSession({ tasks: [URGENT] });
    opened.session.start();
    await opened.session.didIt();
    return opened;
  }

  it('starts a 25-minute timer on the same card and says which kind it is', async () => {
    const { session } = await onWinScreen();
    await session.keepGoing();
    const { phase, timer } = session.getState();
    assert.equal(phase, 'running');
    assert.deepEqual(timer, { total: 25 * 60, left: 25 * 60, kind: 'keep-going' });
    assert.equal(session.card?.task.id, 'urgent');
  });

  it('marks an ordinary timer as a start', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    session.start();
    assert.equal(session.getState().timer?.kind, 'start');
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
    const saved = (await store.loadTasks()).find((task) => task.id === 'urgent');
    assert.equal(saved?.starts, 2);
    assert.equal(saved?.lastStarted, TODAY);
    assert.ok(store.log.some((entry) => entry.line.endsWith('kept going on “Urgent”')));
  });

  it('pays what a start pays when it ends in a win, though today’s start was already paid', async () => {
    const { session } = await onWinScreen();
    assert.equal(session.getState().progress.timber, 1);

    await session.keepGoing();
    assert.equal(session.getState().progress.timber, 1);
    assert.equal(session.getState().reward, null);

    await session.didIt();
    assert.equal(session.getState().phase, 'won');
    assert.equal(session.getState().progress.timber, 2);
    assert.deepEqual(session.getState().reward, { timber: 1, stone: 0, reason: 'For keeping going' });
  });

  it('pays when it runs to zero, and can be chosen again from the win screen that follows', async () => {
    const { session, clock } = await onWinScreen();
    await session.keepGoing();
    clock.advance(25 * 60);
    session.tick();
    await settle();
    assert.equal(session.getState().phase, 'won');
    assert.equal(session.getState().progress.timber, 2);

    await session.keepGoing();
    assert.equal(session.getState().phase, 'running');
    await session.didIt();
    assert.equal(session.getState().progress.timber, 3);
  });

  it('pays nothing when it is abandoned', async () => {
    const { session } = await onWinScreen();
    await session.keepGoing();
    await session.notToday();
    assert.equal(session.getState().progress.timber, 1);
  });

  it('saves the feeling and the pick-up note chosen on the win screen before continuing', async () => {
    const { session, store } = await onWinScreen();
    await session.keepGoing(4, 'Second paragraph.');
    const saved = (await store.loadTasks()).find((task) => task.id === 'urgent');
    assert.equal(saved?.felt, 4);
    assert.equal(saved?.pickUp, 'Second paragraph.');
  });
});

describe('the saved timer', () => {
  it('is written at Start with its real start and end, its length, its kind and the reward it may pay', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    session.start();
    const saved = await store.loadTimer();
    assert.equal(saved?.task, 'urgent');
    assert.equal(saved?.kind, 'start');
    assert.equal(saved?.startedAt, NOON.toISOString());
    assert.equal(saved?.endsAt, new Date(NOON.getTime() + FIRST_TIMER_SECONDS * 1000).toISOString());
    assert.equal(saved?.seconds, FIRST_TIMER_SECONDS);
    assert.deepEqual(saved?.reward, { timber: 1, stone: 0, reason: 'For starting' });
    assert.ok(saved?.session);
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

  it('is removed when the timer ends in a win', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    session.start();
    await session.didIt();
    assert.equal(await store.loadTimer(), null);
  });

  const waysOut: [string, (session: FocusSession) => Promise<void> | void][] = [
    ['put away', (session) => session.notToday()],
    ['finished another way', (session) => session.alreadyDone()],
    ['switched from', (session) => session.another()],
    ['passed over for a later card', (session) => session.show(1)],
    ['made smaller', (session) => session.stuck('tooBig')],
  ];
  for (const [how, leave] of waysOut) {
    it(`is removed when its card is ${how}, and its start is not paid`, async () => {
      const { session, store } = await openSession({ tasks: [URGENT, QUICK, LATER] });
      session.start();
      await leave(session);
      await settle();
      assert.equal(await store.loadTimer(), null);
      assert.equal(session.getState().timer, null);

      // Only finishing pays here; the start that was given up never does.
      const finished = how === 'finished another way';
      assert.equal(session.getState().progress.timber, finished ? 2 : 0);
    });
  }

  it('resumes on opening with the time that is really left, on its own card', async () => {
    const timer = newSavedTimer('urgent', 'keep-going', minutesBeforeNoon(10), KEEP_GOING_SECONDS, rewardForKeepingGoing());
    const { session, notices } = await openSession({ tasks: [URGENT, QUICK], timer });
    const { phase, timer: shown, run } = session.getState();
    assert.equal(phase, 'running');
    assert.deepEqual(shown, { total: KEEP_GOING_SECONDS, left: 15 * 60, kind: 'keep-going' });
    assert.equal(session.card?.task.id, 'urgent');
    assert.deepEqual(run.map((card) => card.task.id), ['urgent', 'quick']);
    assert.deepEqual(notices, []);
  });

  it('goes on counting after it resumes, and pays when it ends in a win', async () => {
    const timer = newSavedTimer('urgent', 'start', minutesBeforeNoon(2), FIRST_TIMER_SECONDS, rewardForStart(URGENT, TODAY));
    const { session, store, clock } = await openSession({ tasks: [URGENT], timer });
    clock.advance(60);
    session.tick();
    assert.equal(session.getState().timer?.left, 120);

    await session.didIt();
    assert.equal(session.getState().progress.timber, 1);
    assert.equal(await store.loadTimer(), null);
  });

  it('is a win when it is found only just ended, as if it had been watched to zero', async () => {
    const timer = newSavedTimer('urgent', 'start', minutesBeforeNoon(8), FIRST_TIMER_SECONDS, rewardForStart(URGENT, TODAY));
    const { session, notices } = await openSession({ tasks: [URGENT], timer });
    await settle();
    assert.equal(session.getState().phase, 'won');
    assert.equal(session.getState().progress.timber, 1);
    assert.deepEqual(notices, ['Time is up']);
  });

  it('is forgotten without a word when its task is gone', async () => {
    const timer = newSavedTimer('deleted', 'start', minutesBeforeNoon(2), FIRST_TIMER_SECONDS, null);
    const { session, store, notices } = await openSession({ tasks: [URGENT], timer });
    assert.equal(session.getState().phase, 'card');
    assert.equal(session.getState().asked, null);
    assert.equal(await store.loadTimer(), null);
    assert.deepEqual(notices, []);
  });

  it('is forgotten without a word when its task is already done', async () => {
    const done = makeTask({ id: 'done', done: TODAY });
    const timer = newSavedTimer('done', 'start', minutesBeforeNoon(60), FIRST_TIMER_SECONDS, rewardForStart(done, TODAY));
    const { session, store } = await openSession({ tasks: [URGENT, done], timer });
    assert.equal(session.getState().phase, 'card');
    assert.equal(session.card?.task.id, 'urgent');
    assert.equal(await store.loadTimer(), null);
    assert.equal(session.getState().progress.timber, 0);
  });

  it('pays its reward once, however many views of the same notes saw it running', async () => {
    const timer = newSavedTimer('urgent', 'start', minutesBeforeNoon(2), FIRST_TIMER_SECONDS, rewardForStart(URGENT, TODAY));
    const first = await openSession({ tasks: [URGENT], timer });
    const second = await openSession({ store: first.store });
    assert.equal(second.session.getState().phase, 'running');

    await first.session.didIt();
    await second.session.didIt();
    assert.equal((await first.store.loadProgress()).timber, 1);
    assert.equal(second.session.getState().reward, null);
  });

  it('leaves a different timer alone when one has taken its place in the notes, and takes no reward for it', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
    session.start();
    const fromTheOtherDevice = newSavedTimer('urgent', 'start', minutesBeforeNoon(1), FIRST_TIMER_SECONDS, rewardForStart(URGENT, TODAY));
    await store.saveTimer(fromTheOtherDevice);

    await session.didIt();
    assert.equal(session.getState().phase, 'won');
    assert.equal(session.getState().progress.timber, 0);
    assert.deepEqual(await store.loadTimer(), fromTheOtherDevice);
  });

  it('pays even when “I did it” comes before the timer has been written', async () => {
    const store = new SlowToSaveTimer({ tasks: [URGENT], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    session.start();
    await session.didIt();
    assert.equal(session.getState().progress.timber, 1);
    assert.equal(await store.loadTimer(), null);
  });

  it('is not picked up again once it was paid', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    session.start();
    await session.didIt();
    await session.open();
    assert.equal(session.getState().phase, 'card');
    assert.equal((await store.loadProgress()).timber, 1);
  });
});

describe('“Did you get to it?”', () => {
  /** A session whose five-minute timer was found an hour after it ended, by a tick after the device slept. */
  async function foundLongEnded(tasks: Task[] = [URGENT]) {
    const opened = await openSession({ tasks });
    opened.session.start();
    opened.clock.advance(FIRST_TIMER_SECONDS + 60 * 60);
    opened.session.tick();
    return opened;
  }

  it('is asked when a tick finds the timer long ended, and nothing is celebrated or paid yet', async () => {
    const { session, store, notices } = await foundLongEnded();
    const { phase, timer, asked, progress } = session.getState();
    assert.equal(phase, 'asked');
    assert.equal(timer, null);
    assert.deepEqual(asked, { kind: 'start', line: 'You started this 65 minutes ago.' });
    assert.equal(progress.timber, 0);
    assert.deepEqual(notices, []);
    assert.notEqual(await store.loadTimer(), null);
  });

  it('is not asked within the grace: a timer that reaches zero while watched goes straight to the win screen', async () => {
    const { session, clock } = await openSession({ tasks: [URGENT] });
    session.start();
    clock.advance(FIRST_TIMER_SECONDS + GRACE_SECONDS);
    session.tick();
    await settle();
    assert.equal(session.getState().phase, 'won');
  });

  it('is asked just past the grace', async () => {
    const { session, clock } = await openSession({ tasks: [URGENT] });
    session.start();
    clock.advance(FIRST_TIMER_SECONDS + GRACE_SECONDS + 1);
    session.tick();
    assert.equal(session.getState().phase, 'asked');
  });

  it('is asked on opening, from the saved timer, with the minutes since the start', async () => {
    const timer = newSavedTimer('urgent', 'start', minutesBeforeNoon(32), FIRST_TIMER_SECONDS, rewardForStart(URGENT, TODAY));
    const { session, notices } = await openSession({ tasks: [URGENT, QUICK], timer });
    assert.equal(session.getState().phase, 'asked');
    assert.equal(session.card?.task.id, 'urgent');
    assert.equal(session.getState().asked?.line, 'You started this 32 minutes ago.');
    assert.deepEqual(notices, []);
  });

  it('says only “earlier” after ninety minutes', async () => {
    const timer = newSavedTimer('urgent', 'start', minutesBeforeNoon(3 * 60), FIRST_TIMER_SECONDS, null);
    const { session } = await openSession({ tasks: [URGENT], timer });
    assert.equal(session.getState().asked?.line, 'You started this earlier.');
  });

  it('says only “earlier” on another day, and is asked again when the day rolls over', async () => {
    const { session, clock } = await foundLongEnded();
    clock.advance(24 * 60 * 60);
    await session.rollOver();
    assert.equal(session.getState().phase, 'asked');
    assert.equal(session.getState().asked?.line, 'You started this earlier.');
  });

  it('“I did” pays the start and shows the win screen, where Keep going is offered', async () => {
    const { session, store } = await foundLongEnded();
    await session.gotToIt();
    const { phase, asked, progress, reward } = session.getState();
    assert.equal(phase, 'won');
    assert.equal(asked, null);
    assert.equal(progress.timber, 1);
    assert.equal(reward?.reason, 'For starting');
    assert.equal(await store.loadTimer(), null);

    await session.keepGoing();
    assert.equal(session.getState().timer?.kind, 'keep-going');
  });

  it('“Not yet” puts the card back to waiting, with a neutral line and nothing paid', async () => {
    const { session, store } = await foundLongEnded();
    await session.notYet();
    const { phase, asked, status, progress } = session.getState();
    assert.equal(phase, 'card');
    assert.equal(asked, null);
    assert.equal(status, 'Ready when you are');
    assert.equal(progress.timber, 0);
    assert.equal(session.card?.task.id, 'urgent');
    assert.equal(await store.loadTimer(), null);

    await session.gotToIt();
    assert.equal(session.getState().phase, 'card');
  });

  it('asks about a Keep going timer in the same way, and yes pays for keeping going', async () => {
    const { session, clock } = await openSession({ tasks: [URGENT] });
    session.start();
    await session.didIt();
    await session.keepGoing();
    clock.advance(KEEP_GOING_SECONDS + 20 * 60);
    session.tick();
    assert.deepEqual(session.getState().asked, { kind: 'keep-going', line: 'You started this 45 minutes ago.' });

    await session.gotToIt();
    assert.equal(session.getState().reward?.reason, 'For keeping going');
    assert.equal(session.getState().progress.timber, 2);
  });

  it('has no answers outside the question', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    session.start();
    await session.gotToIt();
    await session.notYet();
    assert.equal(session.getState().phase, 'running');
    assert.equal(session.getState().progress.timber, 0);
  });

  describe('while it is open', () => {
    it('Start does nothing, so the reward in question is not thrown away unanswered', async () => {
      const { session, store } = await foundLongEnded();
      session.start();
      assert.equal(session.getState().phase, 'asked');
      assert.equal((await store.loadTasks()).find((task) => task.id === 'urgent')?.starts, 1);

      await session.gotToIt();
      assert.equal(session.getState().progress.timber, 1);
    });

    it('a caught thought becomes a task and the question stays', async () => {
      const { session, store } = await foundLongEnded();
      await session.capture('Call Sam');
      assert.equal(session.getState().phase, 'asked');
      assert.equal(session.card?.task.id, 'urgent');
      assert.ok((await store.loadTasks()).some((task) => task.title === 'Call Sam'));
    });

    it('“Another” counts as not yet: the card is switched, nothing is paid and the question is closed', async () => {
      const { session, store } = await foundLongEnded([URGENT, QUICK, LATER]);
      const asked = session.card?.task.id;
      await session.another();
      const { phase, asked: question, progress } = session.getState();
      assert.equal(phase, 'card');
      assert.equal(question, null);
      assert.notEqual(session.card?.task.id, asked);
      assert.equal(progress.timber, 0);
      assert.equal(await store.loadTimer(), null);
    });

    it('“Not today” counts as not yet and puts the card away as it always does', async () => {
      const { session, store } = await foundLongEnded();
      await session.notToday();
      assert.equal(session.getState().phase, 'card');
      assert.equal(session.getState().asked, null);
      assert.equal(session.getState().canUndo, true);
      assert.equal(session.card, null);
      assert.equal(session.getState().progress.timber, 0);
      assert.equal(await store.loadTimer(), null);
    });

    it('“I’m stuck” counts as not yet and makes the card smaller', async () => {
      const { session, store } = await foundLongEnded();
      await session.stuck('tooBig');
      assert.equal(session.getState().phase, 'card');
      assert.equal(session.getState().asked, null);
      assert.equal(session.getState().status, 'Made smaller');
      assert.equal(await store.loadTimer(), null);
    });

    it('“already done” finishes the task and pays for finishing', async () => {
      const { session, store } = await foundLongEnded();
      await session.alreadyDone();
      assert.equal(session.getState().asked, null);
      assert.equal((await store.loadTasks()).find((task) => task.id === 'urgent')?.done, TODAY);
      assert.equal(session.getState().progress.timber, 2);
      assert.equal(await store.loadTimer(), null);
    });

    it('reading the notes again asks again, from the saved timer', async () => {
      const { session } = await foundLongEnded();
      await session.open();
      assert.equal(session.getState().phase, 'asked');
      assert.equal(session.card?.task.id, 'urgent');
    });
  });
});

describe('telling the host a timer started', () => {
  it('happens at Start and at Keep going, with the seconds', async () => {
    const { session, handoffs } = await openSession({ tasks: [URGENT] });
    session.start();
    await settle();
    assert.deepEqual(handoffs, [FIRST_TIMER_SECONDS]);

    await session.didIt();
    await session.keepGoing();
    await settle();
    assert.deepEqual(handoffs, [FIRST_TIMER_SECONDS, KEEP_GOING_SECONDS]);
  });

  it('happens only once the timer is saved, since the hand-off may take the person out of the app', async () => {
    const store = new SlowToSaveTimer({ tasks: [URGENT], progress: OPENED_TODAY });
    const savedWhenTold: (SavedTimer | null)[] = [];
    const { session } = await openSession({
      store,
      timerStarted: () => void store.loadTimer().then((timer) => savedWhenTold.push(timer)),
    });
    session.start();
    assert.equal(savedWhenTold.length, 0);

    await settle();
    await settle();
    assert.equal(savedWhenTold.length, 1);
    assert.equal(savedWhenTold[0]?.task, 'urgent');
  });

  it('does not happen for a timer that is only picked up again', async () => {
    const timer = newSavedTimer('urgent', 'start', minutesBeforeNoon(2), FIRST_TIMER_SECONDS, null);
    const { session, handoffs } = await openSession({ tasks: [URGENT], timer });
    await settle();
    assert.equal(session.getState().phase, 'running');
    assert.deepEqual(handoffs, []);
  });

  it('changes nothing when the host fails', async () => {
    const { session, store } = await openSession({
      tasks: [URGENT],
      timerStarted: () => {
        throw new Error('No such Shortcut.');
      },
    });
    session.start();
    await settle();
    assert.equal(session.getState().phase, 'running');
    assert.notEqual(await store.loadTimer(), null);

    await session.didIt();
    assert.equal(session.getState().progress.timber, 1);
  });
});
