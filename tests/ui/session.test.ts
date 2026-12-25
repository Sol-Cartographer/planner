import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { FIRST_TIMER_SECONDS } from '../../src/core/run.ts';
import { newSavedTimer } from '../../src/core/timer.ts';
import type { Block, Outside, Task } from '../../src/core/types.ts';
import type { Look } from '../../src/settings.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY, makeTask } from '../helpers.ts';
import {
  BEEN_AWAY,
  LATER,
  OPENED_TODAY,
  QUICK,
  RenamesMeanwhile,
  STRONG_DAY,
  StubbornStore,
  TOMORROW,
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

const A_DAY = 24 * 60 * 60;
const block = (taskId: string, time: string, day = TODAY): Block => ({ day, time, minutes: 30, taskId });

/** Counts how often the screen would be drawn again. */
function countRedraws(session: FocusSession) {
  const redraws = { count: 0 };
  session.subscribe(() => (redraws.count += 1));
  return redraws;
}

describe('opening', () => {
  it('builds a run sized by the day’s energy, warm-up first', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK, LATER] });
    assert.deepEqual(runIds(session), ['quick', 'urgent']);
    assert.equal(session.getState().status, 'One small beginning');
  });

  it('greets a return after a gap and starts the day small', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK], progress: BEEN_AWAY });
    assert.equal(session.getState().status, 'Welcome back');
    assert.equal(session.getState().run.length, 1);
  });

  it('has no card when nothing is waiting', async () => {
    assert.equal((await openSession()).session.card, null);
  });

  it('puts the task planned for now first, and says so', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK, LATER], blocks: [block('later', '11:45')] });
    assert.deepEqual(runIds(session), ['later', 'quick']);
    assert.equal(session.getState().status, 'Planned for now');
  });

  it('still says “Welcome back” over a planned task after a gap', async () => {
    const { session } = await openSession({ tasks: [URGENT, LATER], blocks: [block('later', '11:45')], progress: BEEN_AWAY });
    assert.deepEqual(runIds(session), ['later']);
    assert.equal(session.getState().status, 'Welcome back');
  });

  it('goes back to a running timer before anything that is planned', async () => {
    const timer = newSavedTimer('urgent', 'start', minutesBeforeNoon(1), FIRST_TIMER_SECONDS, null);
    const { session } = await openSession({ tasks: [URGENT, QUICK, LATER], blocks: [block('later', '11:45')], timer });
    assert.deepEqual(runIds(session), ['urgent', 'quick']);
    assert.equal(session.getState().phase, 'running');
  });

  it('does not wait for the connected calendars, and takes in what they hold when it comes', async () => {
    const outside = { appointments: [], allDay: [{ day: TODAY, title: 'Holiday' }] };
    const { session, plugin } = makeSession();
    let answer = (_read: { outside: Outside; unread: number }) => undefined as void;
    plugin.calendars = () => new Promise((resolve) => (answer = resolve));
    await session.open();
    assert.equal(session.getState().ready, true);
    answer({ outside, unread: 1 });
    await settle();
    assert.deepEqual(session.getState().outside, outside);
    assert.equal(session.getState().unreadCalendars, 1);
  });

  it('reads the calendars again when the Day screen is opened', async () => {
    const { session, plugin } = await openSession();
    const outside = { appointments: [], allDay: [{ day: TODAY, title: 'Holiday' }] };
    plugin.calendars = async () => ({ outside, unread: 0 });
    session.setMode('day');
    await settle();
    assert.deepEqual(session.getState().outside, outside);
  });

  it('works also when the island cannot be written, with what it holds', async () => {
    const store = new StubbornStore({ tasks: [URGENT], progress: { ...OPENED_TODAY, timber: 7 } });
    store.refusing = true;
    const { session } = await openSession({ store });
    assert.equal(session.getState().ready, true);
    assert.equal(session.getState().progress.timber, 7);
  });

  it('is turned away by a running timer, also by one that was started while the notes were read', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    await store.createTask({ title: 'Something new', due: TODAY }, TODAY);
    const opening = session.open();
    session.start();
    await opening;
    await session.open();
    assert.equal(session.getState().phase, 'running');
    assert.deepEqual(runIds(session), ['urgent']);
  });
});

describe('the clock', () => {
  it('is read again with every beat, and the screen drawn again only for a new minute', async () => {
    const { session, clock } = await openSession({ tasks: [URGENT] });
    await settle();
    const redraws = countRedraws(session);
    clock.advance(59);
    await session.beat();
    assert.equal(redraws.count, 0);
    clock.advance(1);
    await session.beat();
    assert.equal(session.getState().minute, 12 * 60 + 1);
    assert.equal(redraws.count, 1);
  });

  it('asks the connected calendars again as time goes by', async () => {
    const { session, clock, plugin } = await openSession({ outside: { appointments: [], allDay: [] } });
    await settle();
    const moved = { appointments: [{ day: TODAY, time: '15:00', title: 'Choir', minutes: 60 }], allDay: [] };
    plugin.calendars = async () => ({ outside: moved, unread: 0 });
    clock.advance(60);
    await session.beat();
    await settle();
    assert.deepEqual(session.getState().outside, moved);
  });

  it('opens the planner afresh on a new day', async () => {
    const { session, clock } = await openSession({ tasks: [URGENT] });
    session.day.show('2026-12-19');
    clock.advance(A_DAY);
    await session.beat();
    assert.equal(session.getState().today, TOMORROW);
    assert.equal(session.getState().dayShown, TOMORROW);
  });

  it('leaves the day as it is while a timer runs past midnight', async () => {
    const { session, clock } = await openSession({ tasks: [URGENT] });
    session.start();
    clock.advance(A_DAY);
    await session.beat();
    const { today, minute, phase } = session.getState();
    assert.deepEqual({ today, minute, phase }, { today: TODAY, minute: 12 * 60, phase: 'running' });
  });
});

describe('a planner with the day switched off', () => {
  const withoutDay = (session: FocusSession): Look => {
    const { look } = session.getState();
    return { ...look, parts: { ...look.parts, day: false } };
  };

  it('leaves the Day screen for Calm at once, with the Look sheet still open', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    session.setMode('day');
    session.openSheet('look');
    session.setLook(withoutDay(session));
    const { mode, sheet } = session.getState();
    assert.deepEqual({ mode, sheet }, { mode: 'calm', sheet: 'look' });
  });

  it('closes a sheet that plans, and no other', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    await session.openAbout('edit', 'urgent');
    session.setLook(withoutDay(session));
    assert.equal(session.subject?.id, 'urgent');
    await session.openAbout('plan', 'urgent');
    session.setLook(withoutDay(session));
    assert.equal(session.getState().sheet, null);
  });

  it('has no way to the Day screen', async () => {
    const { session } = await openSession();
    session.setLook(withoutDay(session));
    session.setMode('day');
    assert.equal(session.getState().mode, 'calm');
  });
});

describe('connecting a calendar', () => {
  it('is done by the app around the session, which knows whether there is one', () => {
    const { session } = makeSession();
    assert.equal(session.calendarConnected, false);
    session.connectCalendar();
    assert.equal(session.calendarConnected, true);
  });
});

describe('opening again', () => {
  it('leaves the win screen up at midnight, and turns the day once it is answered', async () => {
    const { session, clock } = await openSession({ tasks: [URGENT, QUICK] });
    session.start();
    await session.didIt();
    clock.advance(12 * 60 * 60 + 60);
    await session.beat();
    assert.deepEqual([session.getState().phase, session.getState().today], ['won', TODAY]);
    await session.keep(null, 'Page two.');
    await session.beat();
    assert.equal(session.getState().today, TOMORROW);
  });

  it('works when notes besides the tasks cannot be read, and says that something may be missing', async () => {
    const store = new MemoryStore({ tasks: [URGENT], progress: OPENED_TODAY });
    const unreadable = () => Promise.reject(new Error('Not downloaded.'));
    Object.assign(store, { loadTray: unreadable, loadAppointments: unreadable, loadBlocks: unreadable, loadTimer: unreadable, loadProgress: unreadable, changeProgress: unreadable });
    const { session } = await openSession({ store });
    assert.deepEqual([session.getState().ready, session.card?.task.id], [true, 'urgent']);
    assert.match(session.getState().problem ?? '', /could not be read/);
  });

  it('takes that back once they can be read', async () => {
    const store = new MemoryStore({ tasks: [URGENT], progress: OPENED_TODAY });
    const { loadTray } = store;
    store.loadTray = () => Promise.reject(new Error('Not downloaded.'));
    const { session } = await openSession({ store });
    store.loadTray = loadTray;
    await session.open();
    assert.equal(session.getState().problem, null);
  });
});

describe('a note that was changed outside Focus', () => {
  it('draws nothing again when it says what the screen shows, as after Focus’s own saves', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK] });
    await session.expect(8);
    await settle();
    const redraws = countRedraws(session);
    await session.noteChanged('quick');
    await session.noteChanged('nobody');
    assert.equal(redraws.count, 0);
  });

  it('shows on its card, also while the timer runs', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    session.start();
    await writeInNote(store, 'urgent', { title: 'Really urgent' });
    await session.noteChanged('urgent');
    assert.equal(session.card?.task.title, 'Really urgent');
    assert.equal(session.getState().phase, 'running');
  });

  it('joins as a caught thought does when it is new: in the run while there is room, behind the card on screen', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    for (const title of ['One', 'Two']) await session.noteChanged((await store.createTask({ title }, TODAY)).id);
    assert.deepEqual(session.getState().tasks.map((task) => task.id), ['urgent', 'One', 'Two']);
    assert.deepEqual(runIds(session), ['urgent', 'One']);
  });

  const idle: [string, Partial<Task>][] = [
    ['finished', { done: TODAY }],
    ['put away', { reviewOn: TOMORROW }],
    ['left waiting on someone', { waitingOn: 'Sam' }],
  ];
  for (const [what, changes] of idle) {
    it(`takes a waiting card along once its task is ${what}`, async () => {
      const { session, store } = await openSession({ tasks: [URGENT, QUICK, LATER], progress: STRONG_DAY });
      for (const id of ['later', 'quick']) {
        await writeInNote(store, id, changes);
        await session.noteChanged(id);
      }
      assert.deepEqual(runIds(session), ['urgent']);
      assert.equal(session.getState().status, 'Next up');
    });
  }

  it('takes no card along while a timer, a win or the question is on screen; those still to come leave afterwards', async () => {
    const { session, store, clock } = await openSession({ tasks: [URGENT, QUICK, LATER], progress: STRONG_DAY });
    const finishInNote = async (id: string) => {
      await writeInNote(store, id, { done: TODAY });
      await session.noteChanged(id);
      assert.deepEqual(runIds(session), ['quick', 'urgent', 'later']);
    };
    session.start();
    await finishInNote('urgent');
    clock.advance(FIRST_TIMER_SECONDS + 60 * 60);
    session.tick();
    await finishInNote('quick');
    await session.gotToIt();
    await finishInNote('quick');
    assert.equal(session.getState().phase, 'won');
    await session.finish(null, '');
    assert.deepEqual(runIds(session), ['quick', 'later']);
    assert.equal(session.card?.task.id, 'later');
  });

  it('is there after all when a file that was only replaced is said to be gone', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    session.start();
    await session.noteChanged('urgent');
    assert.equal(session.getState().phase, 'running');
  });
});

describe('a note that was renamed', () => {
  it('keeps its card, its running timer, its blocks and the sheet about it', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK], blocks: [block('quick', '14:00')] });
    session.start();
    await session.openAbout('minis', 'quick');
    await renameNote(store, 'quick', 'Quick call');
    await session.noteRenamed('quick', 'Quick call');
    await settle();
    assert.deepEqual(runIds(session), ['Quick call', 'urgent']);
    assert.equal(session.getState().phase, 'running');
    assert.equal(session.subject?.id, 'Quick call');
    assert.equal(session.day.nextBlock('Quick call')?.time, '14:00');
    assert.equal((await store.loadTimer())?.task, 'Quick call');

    await session.didIt();
    assert.equal(session.getState().progress.timber, 1);
    await session.finish(null, '');
    assert.equal((await noteOf(store, 'Quick call')).done, TODAY);
  });

  it('is the same task to the screens as before', async () => {
    const { session, store } = await openSession({ tasks: [QUICK] });
    const key = session.keyOf('quick');
    for (const [from, to] of [['quick', 'Quick call'], ['Quick call', 'quick'], ['quick', 'Call']] as const) {
      await renameNote(store, from, to);
      await session.noteRenamed(from, to);
      assert.equal(session.keyOf(to), key);
    }
  });

  const arrivals: [string, (session: FocusSession) => Promise<void>][] = [
    ['the app tells of that one', (session) => session.noteChanged('quick')],
    ['Focus opens afresh', (session) => session.open()],
  ];
  for (const [when, arrive] of arrivals) {
    it(`is not the same task to the screens as another that has its old name when ${when}`, async () => {
      const { session, store } = await openSession({ tasks: [QUICK] });
      const key = session.keyOf('quick');
      await renameNote(store, 'quick', 'Quick call');
      await session.noteRenamed('quick', 'Quick call');
      await store.createTask({ title: 'quick' }, TODAY);
      await arrive(session);
      assert.equal(session.keyOf('Quick call'), key);
      assert.notEqual(session.keyOf('quick'), key);
    });
  }

  it('gets nothing that is meant for another that has its old name when Focus opens afresh', async () => {
    const { session, store } = await openSession({ tasks: [QUICK] });
    await renameNote(store, 'quick', 'Quick call');
    await session.noteRenamed('quick', 'Quick call');
    const other = await store.createTask({ title: 'quick' }, TODAY);
    await session.open();
    await session.edit(other, { title: 'Call Ana', step: other.step, due: '', minutes: null, urgency: null });
    assert.equal((await noteOf(store, 'quick')).title, 'Call Ana');
    assert.equal((await noteOf(store, 'Quick call')).title, QUICK.title);
  });

  it('gets what was typed when it still had its old name', async () => {
    const { session, store } = await openSession({ tasks: [QUICK] });
    await renameNote(store, 'quick', 'Quick call');
    await session.noteRenamed('quick', 'Quick call');
    const edit = { title: 'Call Ana', step: QUICK.step, due: '', minutes: QUICK.minutes, urgency: null };
    assert.equal(await session.edit(QUICK, edit), true);
    assert.equal((await noteOf(store, 'Quick call')).title, 'Call Ana');
    assert.equal(session.getState().status, 'Card changed');
  });

  it('gets what was on its way to its old name', async () => {
    const store = new RenamesMeanwhile({ tasks: [QUICK], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    store.renameNext(session, 'quick', 'Quick call');
    assert.equal(await session.minis.add('quick', ['Find the pen']), true);
    assert.deepEqual((await noteOf(store, 'Quick call')).miniTasks, [{ text: 'Find the pen', done: false }]);
    assert.deepEqual(session.getState().tasks, await store.loadTasks());
    assert.equal(session.getState().problem, null);
  });

  it('gets what is being typed under its old name, and the card says nothing of it yet', async () => {
    const store = new RenamesMeanwhile({ tasks: [QUICK], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    store.renameNext(session, 'quick', 'Quick call');
    const edit = { title: 'Call Ana', step: QUICK.step, due: '', minutes: QUICK.minutes, urgency: null };
    assert.equal(await session.edit(QUICK, edit, QUICK, true), true);
    assert.equal((await noteOf(store, 'Quick call')).title, 'Call Ana');
    assert.equal(session.card?.task.title, 'Quick');
  });

  it('is only read again when it was moved to another folder, and joins when Focus did not know it', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    await settle();
    const redraws = countRedraws(session);
    await session.noteRenamed('urgent', 'urgent');
    assert.equal(redraws.count, 0);
    await store.createTask({ title: 'Call Sam' }, TODAY);
    await session.noteRenamed('Untitled', 'Call Sam');
    assert.deepEqual(runIds(session), ['urgent', 'Call Sam']);
  });
});

describe('a plan that was changed outside Focus', () => {
  it('is read again, with the appointments', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, makeTask({ id: 'other' })] });
    const lunch = { day: TOMORROW, time: '13:00', title: 'Lunch', minutes: null };
    await store.addAppointment(lunch);
    await session.planChanged();
    assert.deepEqual(session.getState().appointments, [lunch]);
    await store.changeBlocks(TOMORROW, TODAY, () => [block('urgent', '14:00', TOMORROW)]);
    await session.planChanged();
    assert.deepEqual(session.getState().blocks, [block('urgent', '14:00', TOMORROW)]);
  });
});
