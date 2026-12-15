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
      openNote: () => undefined,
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

describe('a timer nobody came back to', () => {
  it('is set aside quietly instead of being celebrated hours later', async () => {
    const { session, clock, notices } = await openSession({ tasks: [URGENT] });
    session.start();
    clock.advance(300 + 60 * 60);
    session.tick();
    assert.equal(session.getState().phase, 'card');
    assert.equal(session.getState().timer, null);
    assert.equal(session.getState().progress.timber, 0);
    assert.deepEqual(notices, []);
  });
});
