import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { AiError } from '../../src/ai/provider.ts';
import type { AiProvider } from '../../src/ai/provider.ts';
import { blockAlerts } from '../../src/core/alerts.ts';
import { dayRows } from '../../src/core/dayplan.ts';
import { dreadRecord } from '../../src/core/dread.ts';
import { nextNoteText } from '../../src/core/next.ts';
import { rewardForKeepingGoing, rewardForStart } from '../../src/core/rewards.ts';
import { FIRST_TIMER_SECONDS } from '../../src/core/run.ts';
import { NO_TIDY_CONSENT } from '../../src/core/tidy.ts';
import type { Shelf, TidyConsent } from '../../src/core/tidy.ts';
import { KEEP_GOING_SECONDS, newSavedTimer } from '../../src/core/timer.ts';
import type { SavedTimer } from '../../src/core/timer.ts';
import type { Day, Progress, Task } from '../../src/core/types.ts';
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

/** The plugin version the fake host reports unless a test says otherwise. */
const VERSION = '0.4.0';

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
  /** Ids of the given tasks whose note starts in the archive. */
  archived?: string[];
  /** Log notes from before the log was kept by month. */
  dailyLogs?: Record<Day, string>;
  /** What was answered about the tidy before this session; unasked by default. */
  consent?: TidyConsent;
}

/** A session over the given tasks, not opened yet, with the notifications it sends and the hand-offs it makes collected for inspection. */
function makeSession(options: SessionOptions = {}) {
  const clock = makeClock();
  const notices: string[] = [];
  const handoffs: number[] = [];
  // What the plugin around the session knows; a test changes `version` to play an update.
  const plugin = { version: VERSION, consent: options.consent ?? NO_TIDY_CONSENT };
  const store =
    options.store ??
    new MemoryStore({
      tasks: options.tasks ?? [],
      tray: options.tray ?? [],
      progress: options.progress ?? OPENED_TODAY,
      ...(options.timer && { timer: options.timer }),
      ...(options.archived && { archived: options.archived }),
      ...(options.dailyLogs && { dailyLogs: options.dailyLogs }),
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
      version: () => plugin.version,
      tidyConsent: () => plugin.consent,
      saveTidyConsent: (consent) => {
        plugin.consent = consent;
      },
    },
    DEFAULT_SETTINGS.look,
  );
  sessions.push(session);
  return { session, store, clock, notices, handoffs, plugin };
}

/** The same session, opened. */
async function openSession(options: SessionOptions = {}) {
  const made = makeSession(options);
  await made.session.open();
  return made;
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
    assert.deepEqual(await store.loadAppointments(TODAY, TODAY), [{ day: TODAY, time: '09:05', title: 'Dentist', minutes: null }]);
  });

  it('refuses a time that is not a time, or an empty title', async () => {
    const { session } = await openSession();
    assert.equal(await session.addAppointment('later', 'Dentist'), false);
    assert.equal(await session.addAppointment('09:05', '  '), false);
    assert.deepEqual(session.getState().appointments, []);
  });
});

describe('time set aside for a task', () => {
  it('is free while the task is put off with “Not today” and stands again after Undo, with the plan itself never touched', async () => {
    const planned = { day: TODAY, time: '14:00', minutes: 45, taskId: URGENT.id };
    const store = new MemoryStore({ tasks: [URGENT], progress: OPENED_TODAY, blocks: [planned] });
    const { plan } = store;
    const { session } = await openSession({ store });

    /** What the day shows and what would ping, going by what is in the store. */
    const asItStands = async () => {
      const [blocks, tasks] = [await store.loadBlocks(TODAY, TODAY), await store.loadTasks()];
      const rows = dayRows({ day: TODAY, appointments: [], outside: [], blocks, tasks, from: 9 * 60, until: 17 * 60, now: 12 * 60 });
      return { rows: rows.map((row) => row.kind), pings: blockAlerts(blocks, tasks, new Set()).map((alert) => alert.title) };
    };

    const before = await asItStands();
    assert.deepEqual(before, { rows: ['free', 'block', 'free'], pings: ['Planned for now: Urgent'] });

    await session.notToday();
    assert.deepEqual(await asItStands(), { rows: ['free'], pings: [] });
    assert.equal(store.plan, plan);

    await session.undoNotToday();
    assert.deepEqual(await asItStands(), before);
    assert.equal(store.plan, plan);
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

/** A store that cannot write the note that says what is next, as when its file is locked or the vault is read-only. */
class CannotSaveNext extends MemoryStore {
  override async saveNext(_text: string): Promise<void> {
    throw new Error('The note could not be written.');
  }
}

/** A store whose first write of the note takes longer than the ones after it, so a later text could overtake an earlier one. */
class SlowFirstNext extends MemoryStore {
  /** Every text handed over, in the order it reached the note. */
  readonly landed: string[] = [];
  private isFirst = true;

  override async saveNext(text: string): Promise<void> {
    const wasFirst = this.isFirst;
    this.isFirst = false;
    if (wasFirst) await settle();
    this.landed.push(text);
    await super.saveNext(text);
  }
}

describe('the note that says what is next', () => {
  const INVOICE = makeTask({ id: 'invoice', title: 'Send the invoice', step: 'Open last month’s invoice and change the date.', due: TODAY });
  const RENT = makeTask({ id: 'rent', title: 'Pay the rent', step: 'Open the bank.', minutes: 5 });
  const LETTER = makeTask({ id: 'letter', title: 'Answer the letter', step: 'Find the letter.', minutes: 60 });

  /** The note as it reads for a task whose card shows the task's own step. */
  const noteFor = (task: Task) => nextNoteText({ title: task.title, step: task.step });
  const NOTHING = 'Nothing is waiting.\n\nCatch a thought and it becomes your first card.\n\n[Open Focus](obsidian://focus)\n';

  /** A session whose note has been written, so a test starts from what the store holds. */
  async function openAndSettle(options: SessionOptions = {}) {
    const opened = await openSession(options);
    await settle();
    return opened;
  }

  describe('on opening', () => {
    it('names the first card', async () => {
      const { store } = await openAndSettle({ tasks: [INVOICE] });
      assert.equal(
        store.next,
        'Send the invoice\n\nFirst: Open last month’s invoice and change the date.\n\n[Open Focus](obsidian://focus)\n',
      );
    });

    it('names the card on screen, which is the warm-up and not the most urgent task', async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE, RENT] });
      assert.equal(session.card?.task.id, 'rent');
      assert.equal(store.next, noteFor(RENT));
    });

    it('says nothing is waiting in an empty planner', async () => {
      const { store } = await openAndSettle();
      assert.equal(store.next, NOTHING);
    });

    it('gives the gentler step of a dreaded task never started, as its card does', async () => {
      const dreaded = makeTask({ id: 'dentist', title: 'Call the dentist', step: 'Find the number.', flaggedDread: true });
      const { session, store } = await openAndSettle({ tasks: [dreaded] });
      assert.notEqual(session.card?.step, dreaded.step);
      assert.equal(store.next, nextNoteText({ title: dreaded.title, step: session.card?.step ?? '' }));
    });

    it('names the card of a timer found still running, which comes to the front', async () => {
      const timer = newSavedTimer('invoice', 'start', minutesBeforeNoon(1), FIRST_TIMER_SECONDS, null);
      const { session, store } = await openAndSettle({ tasks: [INVOICE, RENT], timer });
      assert.equal(session.card?.task.id, 'invoice');
      assert.equal(store.next, noteFor(INVOICE));
    });

    it('writes nothing before the session is ready', async () => {
      const { session, store } = makeSession({ tasks: [INVOICE] });
      session.setMode('full');
      session.openSheet('capture');
      session.closeSheet();
      await settle();
      assert.equal(store.next, null);
      assert.equal(store.nextWrites, 0);
    });
  });

  describe('while the same card is in hand', () => {
    it('still names it while its timer runs, on its win screen and through “Keep going”', async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE, RENT] });
      session.start();
      await settle();
      assert.equal(store.next, noteFor(RENT));

      await session.didIt();
      await settle();
      assert.equal(session.getState().phase, 'won');
      assert.equal(store.next, noteFor(RENT));

      await session.keepGoing(3, 'Half way.');
      await settle();
      assert.equal(session.getState().phase, 'running');
      assert.equal(store.next, noteFor(RENT));
      assert.equal(store.nextWrites, 1);
    });

    it('still names it while “Did you get to it?” is open', async () => {
      const { session, store, clock } = await openAndSettle({ tasks: [INVOICE] });
      session.start();
      clock.advance(FIRST_TIMER_SECONDS + 60 * 60);
      session.tick();
      await settle();
      assert.equal(session.getState().phase, 'asked');
      assert.equal(store.next, noteFor(INVOICE));
      assert.equal(store.nextWrites, 1);
    });

    it('writes nothing for changes that leave the note saying the same', async () => {
      const { session, store, clock } = await openAndSettle({ tasks: [INVOICE, RENT] });
      session.setMode('full');
      session.setMode('calm');
      session.toggleSheet('look');
      session.closeSheet();
      await session.setEnergy('strong');
      await session.addAppointment('15:00', 'Dentist');
      await session.expect(4);
      session.start();
      clock.advance(30);
      session.tick();
      await settle();
      assert.equal(store.next, noteFor(RENT));
      assert.equal(store.nextWrites, 1);
    });

    it('writes nothing when the planner is opened again and nothing has changed', async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE, RENT] });
      await session.open();
      await settle();
      assert.equal(store.nextWrites, 1);
    });
  });

  describe('when the card changes', () => {
    it('names the next card once the task is finished', async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE, RENT] });
      session.start();
      await session.didIt();
      await session.finish(null, '');
      await settle();
      assert.equal(store.next, noteFor(INVOICE));
    });

    it('names the next card once the task is kept for later', async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE, RENT] });
      session.start();
      await session.didIt();
      await session.keep(null, 'Stopped at page two.');
      await settle();
      assert.equal(store.next, noteFor(INVOICE));
    });

    it('names the next card after “Already done”', async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE, RENT] });
      await session.alreadyDone();
      await settle();
      assert.equal(store.next, noteFor(INVOICE));
    });

    it('names the card “Another” brings in', async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE, RENT, LETTER] });
      await session.another();
      await settle();
      assert.equal(session.card?.task.id, 'letter');
      assert.equal(store.next, noteFor(LETTER));
    });

    it('names the next card after “Not today”, and the first one again after Undo', async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE, RENT] });
      await session.notToday();
      await settle();
      assert.equal(store.next, noteFor(INVOICE));

      await session.undoNotToday();
      await settle();
      assert.equal(store.next, noteFor(RENT));
    });

    it('names a later card of the run once it is chosen', async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE, RENT] });
      session.show(1);
      await settle();
      assert.equal(session.card?.task.id, 'invoice');
      assert.equal(store.next, noteFor(INVOICE));
    });

    it('names a caught thought that becomes the first card of an empty planner', async () => {
      const { session, store } = await openAndSettle();
      await session.capture('Call Sam');
      await settle();
      assert.equal(session.card?.task.title, 'Call Sam');
      assert.equal(store.next, nextNoteText({ title: 'Call Sam', step: session.card?.step ?? '' }));
      assert.equal(store.nextWrites, 2);
    });

    it('is left alone by a caught thought that does not move the card', async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE, RENT] });
      await session.capture('Call Sam');
      await settle();
      assert.equal(store.next, noteFor(RENT));
      assert.equal(store.nextWrites, 1);
    });

    it('takes up a new title and a new step from the edit sheet', async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE] });
      await session.edit({ title: 'Send the March invoice', step: 'Open the folder.', due: '', minutes: 25 });
      await settle();
      assert.equal(store.next, 'Send the March invoice\n\nFirst: Open the folder.\n\n[Open Focus](obsidian://focus)\n');
    });

    it('takes up the smaller step “I’m stuck” gives the card', async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE] });
      await session.stuck('tooBig');
      await settle();
      assert.notEqual(session.card?.step, INVOICE.step);
      assert.equal(store.next, nextNoteText({ title: INVOICE.title, step: session.card?.step ?? '' }));
    });
  });

  describe('once the run is complete', () => {
    it('names what tomorrow would offer first: here the task just kept for later', async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE] });
      session.start();
      await session.didIt();
      await session.keep(null, '');
      await settle();
      assert.equal(session.card, null);
      assert.equal(store.next, noteFor(INVOICE));
      assert.equal(store.nextWrites, 1);
    });

    it('names a task that was left out of the run', async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE, RENT, LETTER] });
      await session.alreadyDone();
      await session.alreadyDone();
      await settle();
      assert.equal(session.card, null);
      assert.equal(store.next, noteFor(LETTER));
    });

    it('names a task put off with “Not today”, since tomorrow is when it comes back', async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE] });
      await session.notToday();
      await settle();
      assert.equal(session.card, null);
      assert.equal(store.next, noteFor(INVOICE));
    });

    it('says nothing is waiting when everything is finished', async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE] });
      await session.alreadyDone();
      await settle();
      assert.equal(store.next, NOTHING);
    });

    it('does not name a task that is waiting on someone', async () => {
      const waiting = makeTask({ id: 'waiting', title: 'Waiting', waitingOn: 'Sam' });
      const { session, store } = await openAndSettle({ tasks: [INVOICE, waiting] });
      await session.alreadyDone();
      await settle();
      assert.equal(store.next, NOTHING);
    });

    it('names the card “One more” adds', async () => {
      const { session, store } = await openAndSettle({ tasks: [INVOICE, RENT, LETTER] });
      await session.alreadyDone();
      await session.alreadyDone();
      session.oneMore();
      await settle();
      assert.equal(session.card?.task.id, 'letter');
      assert.equal(store.next, noteFor(LETTER));
    });
  });

  describe('in the vault', () => {
    it('is plain words: a title’s links and tags make no backlink and no tag', async () => {
      const linked = makeTask({ id: 'linked', title: 'Pay [[Rent|the rent]] to [[a link]] #tag', step: 'Open [[Bank]] #money' });
      const { store } = await openAndSettle({ tasks: [linked] });
      assert.equal(store.next, 'Pay the rent to a link \\#tag\n\nFirst: Open Bank \\#money\n\n[Open Focus](obsidian://focus)\n');
    });

    it('is handed to the store only when what it says has changed', async () => {
      const store = new SlowFirstNext({ tasks: [INVOICE, RENT], progress: OPENED_TODAY });
      const { session } = await openSession({ store });
      session.setMode('full');
      session.start();
      await session.didIt();
      await session.open();
      await settle();
      await settle();
      assert.deepEqual(store.landed, [noteFor(RENT)]);
    });

    it('lands in the order the changes were made, however long a write takes', async () => {
      const store = new SlowFirstNext({ tasks: [INVOICE, RENT], progress: OPENED_TODAY });
      const { session } = await openSession({ store });
      await session.alreadyDone();
      await settle();
      await settle();
      assert.deepEqual(store.landed, [noteFor(RENT), noteFor(INVOICE)]);
      assert.equal(store.next, noteFor(INVOICE));
    });

    it('never fails an action or raises a problem when the note cannot be written', async () => {
      const store = new CannotSaveNext({ tasks: [INVOICE, RENT], progress: OPENED_TODAY });
      const { session } = await openSession({ store });
      session.start();
      await session.didIt();
      await session.finish(null, '');
      await session.notToday();
      await session.capture('Call Sam');
      await settle();

      assert.equal(session.getState().problem, null);
      assert.equal(session.card?.task.title, 'Call Sam');
      assert.equal(store.next, null);
    });
  });
});

/** A store whose vault refuses every move and every merge, as when a file is locked or sync is mid-way. */
class RefusesToTidy extends MemoryStore {
  override async moveTask(_id: string, _shelf: Shelf): Promise<boolean> {
    return false;
  }

  override async mergeDailyLog(_day: Day): Promise<boolean> {
    return false;
  }
}

describe('the shelves', () => {
  const FINISHED = makeTask({ id: 'finished', title: 'Finished', done: '2026-12-10' });
  const LONG_DONE = makeTask({ id: 'long-done', title: 'Long done', done: '2026-11-02' });
  const OLD_LOGS = { '2026-11-29': '- 09:00 opened\n', '2026-11-30': '- 08:15 opened\n' };
  const TIDY_PROBLEM = 'Some notes could not be moved. They are where they were, and nothing was lost.';

  describe('finishing', () => {
    it('moves the note to the archive when the task is finished from the win screen', async () => {
      const { session, store } = await openSession({ tasks: [URGENT] });
      session.start();
      await session.didIt();
      await session.finish(null, '');
      assert.deepEqual(await store.loadShelves(), { tasks: [], archive: ['urgent'] });
    });

    it('moves the note to the archive on “already done”', async () => {
      const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
      await session.alreadyDone();
      assert.deepEqual(await store.loadShelves(), { tasks: ['urgent'], archive: ['quick'] });
    });

    it('moves nothing when the card is kept for later', async () => {
      const { session, store } = await openSession({ tasks: [URGENT] });
      session.start();
      await session.didIt();
      await session.keep(null, '');
      assert.deepEqual(await store.loadShelves(), { tasks: ['urgent'], archive: [] });
    });

    it('still finishes the task when its note cannot be moved, and says nothing of it', async () => {
      const store = new RefusesToTidy({ tasks: [URGENT, QUICK], progress: OPENED_TODAY });
      const { session } = await openSession({ store });
      await session.alreadyDone();
      assert.equal((await store.loadTasks()).find((task) => task.id === 'quick')?.done, TODAY);
      assert.equal(session.getState().status, 'Finished. That one is done.');
      assert.equal(session.getState().problem, null);
      assert.equal(session.card?.task.id, 'urgent');
    });

    it('keeps archived tasks among the session’s tasks, so “How it really felt” still has them', async () => {
      const rated = makeTask({ id: 'rated', title: 'Call the bank', done: '2026-12-13', flaggedDread: true, expected: 8, felt: 4 });
      const { session } = await openSession({ tasks: [URGENT, rated], archived: ['rated'] });
      assert.deepEqual(dreadRecord(session.getState().tasks, 5).entries, [{ title: 'Call the bank', expected: 8, felt: 4 }]);
    });
  });

  describe('a note reopened by hand', () => {
    it('goes back among the open tasks on opening, without a question', async () => {
      const reopened = makeTask({ id: 'reopened', title: 'Reopened' });
      const { session, store, plugin } = await openSession({ tasks: [reopened], archived: ['reopened'] });
      assert.deepEqual(await store.loadShelves(), { tasks: ['reopened'], archive: [] });
      assert.equal(session.getState().tidyOffer, null);
      assert.deepEqual(plugin.consent, NO_TIDY_CONSENT);
      assert.equal(session.card?.task.id, 'reopened');
    });

    it('goes back even when the tidy was put off', async () => {
      const reopened = makeTask({ id: 'reopened', title: 'Reopened' });
      const { store } = await openSession({
        tasks: [reopened, FINISHED],
        archived: ['reopened'],
        consent: { answer: 'notNow', version: VERSION },
      });
      assert.deepEqual(await store.loadShelves(), { tasks: ['reopened', 'finished'], archive: [] });
    });
  });

  describe('the tidy question', () => {
    it('is never put to an empty planner', async () => {
      const { session } = await openSession();
      assert.equal(session.getState().tidyOffer, null);
    });

    it('is not put when every note is where its task belongs', async () => {
      const { session } = await openSession({ tasks: [URGENT, FINISHED], archived: ['finished'] });
      assert.equal(session.getState().tidyOffer, null);
    });

    it('says how many finished notes and daily logs there are, and moves nothing before the answer', async () => {
      const { session, store, plugin } = await openSession({ tasks: [URGENT, FINISHED, LONG_DONE], dailyLogs: OLD_LOGS });
      assert.deepEqual(session.getState().tidyOffer, { finished: 2, dailyLogs: 2 });
      assert.deepEqual(await store.loadShelves(), { tasks: ['urgent', 'finished', 'long-done'], archive: [] });
      assert.deepEqual(await store.loadDailyLogs(), ['2026-11-29', '2026-11-30']);
      assert.deepEqual(store.trashed, []);
      assert.deepEqual(plugin.consent, NO_TIDY_CONSENT);
    });

    it('is asked for daily logs alone, and for finished notes alone', async () => {
      const logsOnly = await openSession({ tasks: [URGENT], dailyLogs: OLD_LOGS });
      assert.deepEqual(logsOnly.session.getState().tidyOffer, { finished: 0, dailyLogs: 2 });
      const notesOnly = await openSession({ tasks: [FINISHED] });
      assert.deepEqual(notesOnly.session.getState().tidyOffer, { finished: 1, dailyLogs: 0 });
    });

    it('is worked out again on every opening, so a reload shows the notes as they now are', async () => {
      const { session, store } = await openSession({ tasks: [URGENT, FINISHED] });
      assert.deepEqual(session.getState().tidyOffer, { finished: 1, dailyLogs: 0 });
      await store.moveTask('finished', 'archive');
      await session.open();
      assert.equal(session.getState().tidyOffer, null);
    });

    it('is still worked out when a saved timer is picked up, and waits until a card is waiting again', async () => {
      const timer = newSavedTimer('urgent', 'start', minutesBeforeNoon(1), FIRST_TIMER_SECONDS, null);
      const { session } = await openSession({ tasks: [URGENT, FINISHED], timer });
      assert.equal(session.getState().phase, 'running');
      assert.deepEqual(session.getState().tidyOffer, { finished: 1, dailyLogs: 0 });
      assert.equal(session.tidyQuestion, null);

      await session.didIt();
      assert.equal(session.getState().phase, 'won');
      assert.equal(session.tidyQuestion, null);

      await session.keep(null, '');
      assert.deepEqual(session.tidyQuestion, { finished: 1, dailyLogs: 0 });
    });

    it('is shown over a waiting card, and never over a timer or “Did you get to it?”', async () => {
      const { session, clock } = await openSession({ tasks: [URGENT, FINISHED] });
      assert.deepEqual(session.tidyQuestion, { finished: 1, dailyLogs: 0 });

      session.start();
      assert.equal(session.tidyQuestion, null);

      clock.advance(FIRST_TIMER_SECONDS + GRACE_SECONDS + 60);
      session.tick();
      assert.equal(session.getState().phase, 'asked');
      assert.equal(session.tidyQuestion, null);

      await session.notYet();
      assert.deepEqual(session.tidyQuestion, { finished: 1, dailyLogs: 0 });
    });

    it('is left as it is by an opening that a running timer turns away', async () => {
      const reopened = makeTask({ id: 'reopened', title: 'Reopened', done: '2026-12-01' });
      const { session, store } = await openSession({ tasks: [URGENT, reopened], archived: ['reopened'] });
      session.start();
      await store.saveTask({ ...reopened, done: null });
      await session.open();
      assert.deepEqual(await store.loadShelves(), { tasks: ['urgent'], archive: ['reopened'] });
    });
  });

  describe('“Yes, tidy”', () => {
    it('archives every finished note, joins every daily log, remembers the yes and says it is done', async () => {
      const { session, store, plugin } = await openSession({ tasks: [URGENT, FINISHED, LONG_DONE], dailyLogs: OLD_LOGS });
      const statusBefore = session.getState().status;
      assert.equal(session.getState().tidied, false);
      await session.tidy();

      assert.deepEqual(await store.loadShelves(), { tasks: ['urgent'], archive: ['finished', 'long-done'] });
      assert.equal(store.logNotes.get('2026-11'), '## 2026-11-29\n\n- 09:00 opened\n\n## 2026-11-30\n\n- 08:15 opened\n');
      assert.deepEqual(store.trashed, ['2026-11-29', '2026-11-30']);
      assert.deepEqual(await store.loadDailyLogs(), []);
      assert.deepEqual(plugin.consent, { answer: 'yes', version: VERSION });
      assert.equal(session.getState().tidyOffer, null);
      assert.equal(session.getState().tidied, true);
      assert.equal(session.saysTidied, true);
      assert.equal(session.getState().status, statusBefore);
      assert.equal(session.getState().problem, null);
    });

    it('leaves an Undo that is still offered, and the status line that announces it', async () => {
      const { session, store } = await openSession({ tasks: [URGENT, QUICK, FINISHED] });
      await session.notToday();
      await session.tidy();
      assert.equal(session.getState().tidied, true);
      assert.equal(session.getState().status, 'Back tomorrow');
      assert.equal(session.getState().canUndo, true);

      await session.undoNotToday();
      assert.equal((await store.loadTasks()).find((task) => task.id === 'quick')?.reviewOn, null);
      assert.deepEqual(session.getState().run.map((card) => card.task.id), ['quick', 'urgent']);
    });

    it('stops saying it is done once the timer starts, and does not say it again afterwards', async () => {
      const { session } = await openSession({ tasks: [URGENT, FINISHED] });
      await session.tidy();
      session.start();
      assert.equal(session.getState().tidied, false);
      assert.equal(session.saysTidied, false);
      await session.didIt();
      await session.keep(null, '');
      assert.equal(session.saysTidied, false);
    });

    it('stops saying it is done after “Another”', async () => {
      const { session } = await openSession({ tasks: [URGENT, QUICK, FINISHED] });
      await session.tidy();
      await session.another();
      assert.equal(session.getState().tidied, false);
    });

    it('stops saying it is done once a captured thought changes the tasks', async () => {
      const { session } = await openSession({ tasks: [URGENT, FINISHED] });
      await session.tidy();
      await session.capture('Call the vet');
      assert.equal(session.getState().tidied, false);
    });

    it('stops saying it is done when the notes are read again', async () => {
      const { session } = await openSession({ tasks: [URGENT, FINISHED] });
      await session.tidy();
      await session.open();
      assert.equal(session.getState().tidied, false);
    });

    it('keeps saying it is done through things that are not the person moving on, like opening a sheet', async () => {
      const { session } = await openSession({ tasks: [URGENT, FINISHED] });
      await session.tidy();
      session.openSheet('look');
      session.closeSheet();
      assert.equal(session.getState().tidied, true);
    });

    it('takes the question away at the press, before the notes have been moved', async () => {
      const { session } = await openSession({ tasks: [URGENT, FINISHED] });
      const tidying = session.tidy();
      assert.equal(session.getState().tidyOffer, null);
      await tidying;
    });

    it('leaves the open tasks and the run as they were', async () => {
      const { session } = await openSession({ tasks: [URGENT, QUICK, FINISHED] });
      const before = session.getState();
      await session.tidy();
      assert.equal(session.getState().run, before.run);
      assert.equal(session.getState().tasks, before.tasks);
    });

    it('says so plainly when the vault refuses a move, and still remembers the yes', async () => {
      const store = new RefusesToTidy({ tasks: [URGENT, FINISHED], dailyLogs: OLD_LOGS, progress: OPENED_TODAY });
      const { session, plugin } = await openSession({ store });
      const statusBefore = session.getState().status;
      await session.tidy();

      assert.equal(session.getState().problem, TIDY_PROBLEM);
      assert.equal(session.getState().tidied, false);
      assert.equal(session.getState().status, statusBefore);
      assert.equal(session.getState().tidyOffer, null);
      assert.deepEqual(plugin.consent, { answer: 'yes', version: VERSION });
    });

    it('tidies without a word on later openings, for strays that turn up after the yes', async () => {
      const { session, store } = await openSession({
        tasks: [URGENT, FINISHED],
        dailyLogs: OLD_LOGS,
        consent: { answer: 'yes', version: '0.3.0' },
      });
      assert.deepEqual(await store.loadShelves(), { tasks: ['urgent'], archive: ['finished'] });
      assert.deepEqual(store.trashed, ['2026-11-29', '2026-11-30']);
      assert.equal(session.getState().tidyOffer, null);
      assert.equal(session.getState().tidied, false);
      assert.equal(session.getState().status, 'One small beginning');
    });

    it('stays silent on opening when the vault refuses, and does not ask again', async () => {
      const store = new RefusesToTidy({ tasks: [URGENT, FINISHED], dailyLogs: OLD_LOGS, progress: OPENED_TODAY });
      const { session } = await openSession({ store, consent: { answer: 'yes', version: VERSION } });
      assert.equal(session.getState().problem, null);
      assert.equal(session.getState().tidyOffer, null);
      assert.equal(session.getState().status, 'One small beginning');
    });
  });

  describe('“Not now”', () => {
    it('moves nothing, remembers the answer with the version, and takes the question away', async () => {
      const { session, store, plugin } = await openSession({ tasks: [URGENT, FINISHED], dailyLogs: OLD_LOGS });
      await session.tidyLater();
      assert.equal(session.getState().tidyOffer, null);
      assert.deepEqual(plugin.consent, { answer: 'notNow', version: VERSION });
      assert.deepEqual(await store.loadShelves(), { tasks: ['urgent', 'finished'], archive: [] });
      assert.deepEqual(store.trashed, []);
    });

    it('leaves the status line alone, and with it an Undo that is still offered', async () => {
      const { session } = await openSession({ tasks: [URGENT, QUICK, FINISHED] });
      await session.notToday();
      await session.tidyLater();
      assert.equal(session.getState().status, 'Back tomorrow');
      assert.equal(session.getState().canUndo, true);
    });

    it('is not asked again in the same version, is asked once in the next, and then not until the one after', async () => {
      const { session, plugin } = await openSession({ tasks: [URGENT, FINISHED] });
      await session.tidyLater();
      await session.open();
      assert.equal(session.getState().tidyOffer, null);

      plugin.version = '0.4.1';
      await session.open();
      assert.deepEqual(session.getState().tidyOffer, { finished: 1, dailyLogs: 0 });

      await session.tidyLater();
      assert.deepEqual(plugin.consent, { answer: 'notNow', version: '0.4.1' });
      await session.open();
      assert.equal(session.getState().tidyOffer, null);

      plugin.version = '0.5.0';
      await session.open();
      assert.deepEqual(session.getState().tidyOffer, { finished: 1, dailyLogs: 0 });
    });
  });

  describe('asking by command', () => {
    it('puts the question even after “Not now” in this version', async () => {
      const { session, store } = await openSession({
        tasks: [URGENT, FINISHED],
        consent: { answer: 'notNow', version: VERSION },
      });
      assert.equal(session.getState().tidyOffer, null);
      assert.equal(await session.offerTidy(), true);
      assert.deepEqual(session.getState().tidyOffer, { finished: 1, dailyLogs: 0 });
      assert.deepEqual(await store.loadShelves(), { tasks: ['urgent', 'finished'], archive: [] });
    });

    it('answers false and shows nothing when there is nothing to tidy', async () => {
      const { session } = await openSession({ tasks: [URGENT, FINISHED], archived: ['finished'] });
      assert.equal(await session.offerTidy(), false);
      assert.equal(session.getState().tidyOffer, null);
    });

    it('counts the notes as they are now, not as they were on opening', async () => {
      const { session, store } = await openSession({ tasks: [URGENT, FINISHED, LONG_DONE] });
      await session.tidyLater();
      await store.moveTask('finished', 'archive');
      assert.equal(await session.offerTidy(), true);
      assert.deepEqual(session.getState().tidyOffer, { finished: 1, dailyLogs: 0 });
    });

    it('tidies at once after an earlier yes, and says how it went', async () => {
      const store = new RefusesToTidy({ tasks: [URGENT, FINISHED], progress: OPENED_TODAY });
      const refused = await openSession({ store, consent: { answer: 'yes', version: VERSION } });
      assert.equal(await refused.session.offerTidy(), true);
      assert.equal(refused.session.getState().problem, TIDY_PROBLEM);
      assert.equal(refused.session.getState().tidyOffer, null);

      const worked = await openSession({ tasks: [URGENT], consent: { answer: 'yes', version: VERSION } });
      await worked.store.saveTask(FINISHED);
      await worked.session.open();
      await worked.store.moveTask('finished', 'tasks');
      assert.equal(await worked.session.offerTidy(), true);
      assert.equal(worked.session.getState().tidied, true);
      assert.deepEqual(await worked.store.loadShelves(), { tasks: ['urgent'], archive: ['finished'] });
    });

    it('takes “Tidied” away when it puts the question again', async () => {
      const { session, store } = await openSession({ tasks: [URGENT, FINISHED, LONG_DONE] });
      await session.tidy();
      await store.moveTask('long-done', 'tasks');
      await session.tidyLater();
      assert.equal(await session.offerTidy(), true);
      assert.equal(session.getState().tidied, false);
      assert.deepEqual(session.getState().tidyOffer, { finished: 1, dailyLogs: 0 });
    });
  });

  describe('the log', () => {
    it('writes a title’s links and tags as plain words, so the log makes no backlink and no tag', async () => {
      const linked = makeTask({ id: 'linked', title: 'Pay [[Rent|the rent]] #home' });
      const { session, store } = await openSession({ tasks: [linked] });
      await session.alreadyDone();
      await settle();
      const line = store.log.at(-1)?.line ?? '';
      assert.equal(line, '12:00 finished “Pay the rent \\#home” (already done)');
      assert.equal(store.logNotes.get('2026-12')?.includes('[['), false);
    });
  });
});
