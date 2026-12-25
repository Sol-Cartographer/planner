import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Appointment, Block } from '../../src/core/types.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { LATER, OPENED_TODAY, QUICK, STRONG_DAY, TOMORROW, URGENT, logged, noteOf, openSession, writeInNote } from './sessions.ts';
import type { SessionOptions } from './sessions.ts';

const SATURDAY = '2026-12-19';

const block = (taskId: string, time: string, minutes = 30, day = TODAY): Block => ({ day, time, minutes, taskId });
const appointment = (time: string, minutes: number | null, day = TODAY): Appointment => ({ day, time, title: 'Team call', minutes });

/** A day as `14:00 urgent`, with the free time as `12:00 free`. */
const rows = (session: FocusSession, day?: string) =>
  session.day.rows(day).map((row) => {
    const clock = `${String(Math.floor(row.start / 60)).padStart(2, '0')}:${String(row.start % 60).padStart(2, '0')}`;
    return `${clock} ${row.kind === 'free' ? 'free' : row.kind === 'block' ? row.task.id : row.appointment.title}`;
  });

const planOf = async (store: MemoryStore, day = TODAY) =>
  (await store.loadBlocks(day, day)).map(({ time, minutes, taskId }) => `${time} ${minutes} ${taskId}`).sort();

const TASKS = [URGENT, QUICK, LATER];

describe('the day shown', () => {
  it('is today after opening, and free time begins now', async () => {
    const { session } = await openSession({ tasks: TASKS, blocks: [block('urgent', '14:00'), block('later', '09:00', 30, TOMORROW)] });
    assert.deepEqual(rows(session), ['12:00 free', '14:00 urgent', '14:40 free']);
    session.day.show(TOMORROW);
    assert.deepEqual(rows(session), ['08:00 free', '09:00 later', '09:40 free']);
    await session.open();
    assert.equal(session.getState().dayShown, TODAY);
  });

  it('holds what the connected calendars hold, once they are read', async () => {
    const outside = { appointments: [appointment('15:00', 60)], allDay: [] };
    const { session } = await openSession({ outside });
    await session.beat();
    assert.deepEqual(rows(session), ['12:00 free', '15:00 Team call', '16:10 free']);
  });

  const hours: [string, { from: string; until: string }, string[]][] = [
    ['ends with the day when the hard stop is after midnight', { from: '20:00', until: '01:00' }, ['20:00', '22:00']],
    ['has no end of its own when the hard stop is no time', { from: '20:00', until: 'late' }, ['20:00', '22:00']],
  ];
  for (const [what, plannedHours, starts] of hours) {
    it(what, async () => {
      const { session, plugin } = await openSession();
      plugin.hours = plannedHours;
      assert.deepEqual(session.day.starts(TOMORROW, 90), starts);
    });
  }
});

describe('the starts offered', () => {
  it('leave time for all of it, around whatever has a line that day', async () => {
    const { session } = await openSession({
      tasks: TASKS,
      blocks: [block('urgent', '12:00', 60)],
      appointments: [appointment('15:00', 60)],
    });
    assert.deepEqual(session.day.starts(TODAY, 60), ['13:10', '16:10']);
  });

  it('take no notice of a task that was put off, or of the block being moved', async () => {
    const own = block('urgent', '12:00', 330);
    const { session, store } = await openSession({ tasks: TASKS, blocks: [own] });
    assert.deepEqual(session.day.starts(TODAY, 60), []);
    assert.deepEqual(session.day.starts(TODAY, 60, own), ['12:00', '14:00', '16:00']);
    await writeInNote(store, 'urgent', { reviewOn: TOMORROW });
    await session.noteChanged('urgent');
    assert.deepEqual(session.day.starts(TODAY, 60), ['12:00', '14:00', '16:00']);
  });
});

describe('planning a task', () => {
  it('puts a block in the plan, says when and closes the sheet', async () => {
    const { session, store } = await openSession({ tasks: TASKS });
    await session.openAbout('plan', 'later');
    assert.equal(await session.day.plan('later', { day: TODAY, time: '9:05', minutes: 45 }), true);
    assert.deepEqual(await planOf(store), ['09:05 45 later']);
    assert.equal(session.day.nextBlock('later'), null);
    const { dayLine, status, sheet } = session.getState();
    assert.deepEqual({ dayLine, status, sheet }, { dayLine: 'Planned for 09:05', status: 'One small beginning', sheet: null });
    assert.equal(logged(store).at(-1), 'planned “Later” for 09:05');
  });

  it('is not spoken of any more once the Day screen is left', async () => {
    const { session } = await openSession({ tasks: TASKS });
    session.setMode('day');
    await session.day.plan('later', { day: TODAY, time: '14:00', minutes: 30 });
    session.setMode('calm');
    assert.equal(session.getState().dayLine, '');
  });

  const days: [string, string, string][] = [
    [TOMORROW, 'Planned for 14:00 tomorrow', 'planned “Quick” for 14:00 on 16 Dec'],
    [SATURDAY, 'Planned for 14:00 on Saturday 19 Dec', 'planned “Quick” for 14:00 on 19 Dec'],
  ];
  for (const [day, line, inLog] of days) {
    it(`says “${line}”, over the card too when the card asked`, async () => {
      const { session, store } = await openSession({ tasks: TASKS });
      await session.day.plan('quick', { day, time: '14:00', minutes: 30 });
      assert.equal(session.getState().dayLine, line);
      assert.equal(session.getState().status, line);
      assert.equal(logged(store).at(-1), inLog);
      assert.equal(session.day.nextBlock('quick')?.day, day);
    });
  }

  it('is refused for a time that is no time of day and for an unknown task, and the sheet stays', async () => {
    const { session, store } = await openSession({ tasks: TASKS });
    await session.openAbout('plan', 'later');
    assert.equal(await session.day.plan('later', { day: TODAY, time: '25:00', minutes: 30 }), false);
    assert.equal(await session.day.plan('nobody', { day: TODAY, time: '14:00', minutes: 30 }), false);
    assert.equal(session.getState().sheet, 'plan');
    assert.equal(store.plan, '');
  });

  it('is never refused for lack of room, and any length is brought into range', async () => {
    const { session, store } = await openSession({ tasks: TASKS, blocks: [block('urgent', '14:00')] });
    await session.day.plan('later', { day: TODAY, time: '14:00', minutes: 1 });
    await session.day.plan('quick', { day: TODAY, time: '14:00', minutes: Number.NaN });
    assert.deepEqual(await planOf(store), ['14:00 15 quick', '14:00 30 urgent', '14:00 5 later']);
  });

  it('plans once when it is pressed twice', async () => {
    const { session, store } = await openSession({ tasks: TASKS });
    const slot = { day: TODAY, time: '14:00', minutes: 30 };
    await Promise.all([session.day.plan('later', slot), session.day.plan('later', slot)]);
    assert.deepEqual(await planOf(store), ['14:00 30 later']);
  });

  it('brings a task that was put away back for that day, or its block would not be seen', async () => {
    const { session, store } = await openSession({ tasks: [{ ...LATER, reviewOn: '2026-12-31' }] });
    await session.day.plan('later', { day: SATURDAY, time: '14:00', minutes: 30 });
    assert.equal((await noteOf(store, 'later')).reviewOn, SATURDAY);
    assert.ok(rows(session, SATURDAY).includes('14:00 later'));
  });
});

describe('moving a block', () => {
  const own = block('urgent', '14:00');

  it('gives it another time and length on its day', async () => {
    const { session, store } = await openSession({ tasks: TASKS, blocks: [own, block('later', '16:00')] });
    assert.equal(await session.day.moveBlock(own, { day: TODAY, time: '15:00', minutes: 45 }), true);
    assert.deepEqual(await planOf(store), ['15:00 45 urgent', '16:00 30 later']);
    assert.equal(session.getState().dayLine, 'Planned for 15:00');
  });

  it('takes it to another day', async () => {
    const { session, store } = await openSession({ tasks: TASKS, blocks: [own, block('later', '16:00')] });
    await session.day.moveBlock(own, { day: TOMORROW, time: '09:00', minutes: 45 });
    assert.deepEqual(await planOf(store), ['16:00 30 later']);
    assert.deepEqual(await planOf(store, TOMORROW), ['09:00 45 urgent']);
    assert.equal(session.getState().dayLine, 'Planned for 09:00 tomorrow');
  });

  it('leaves a sheet that is still open with the block as it is now', async () => {
    const { session } = await openSession({ tasks: TASKS, blocks: [own] });
    session.day.openBlock(own);
    await session.day.moveBlock(own, { day: TODAY, time: '15:00', minutes: 45 });
    assert.deepEqual(session.getState().blockOpen, block('urgent', '15:00', 45));
  });

  it('makes nothing of one that is no longer in the plan, and shows the plan as it is', async () => {
    const { session, store } = await openSession({ tasks: TASKS, blocks: [own] });
    await store.changeBlocks(TODAY, TODAY, () => [block('later', '16:00')]);
    assert.equal(await session.day.moveBlock(own, { day: TOMORROW, time: '15:00', minutes: 30 }), false);
    assert.deepEqual(rows(session), ['12:00 free', '16:00 later', '16:40 free']);
    assert.deepEqual(await planOf(store, TOMORROW), []);
  });

  it('never leaves it nowhere when it fails half-way to another day', async () => {
    class RefusesToday extends MemoryStore {
      private asked = 0;
      override changeBlocks(...change: Parameters<MemoryStore['changeBlocks']>) {
        this.asked += change[0] === TODAY ? 1 : 0;
        return this.asked === 2 ? Promise.reject(new Error('The file is locked.')) : super.changeBlocks(...change);
      }
    }
    const store = new RefusesToday({ tasks: TASKS, blocks: [own], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    assert.equal(await session.day.moveBlock(own, { day: TOMORROW, time: '15:00', minutes: 30 }), false);
    assert.deepEqual([...(await planOf(store)), ...(await planOf(store, TOMORROW))], ['14:00 30 urgent', '15:00 30 urgent']);
  });

  it('offers nothing to put back when the block it should remove is gone already', async () => {
    const { session } = await openSession({ tasks: TASKS });
    await session.day.removeBlock(own);
    assert.equal(session.getState().undoLine, null);
  });
});

describe('“Plan it for me”', () => {
  const offered: [string, SessionOptions, boolean][] = [
    ['on an empty day with something in the run', { tasks: TASKS }, true],
    ['not when there is nothing to plan', {}, false],
    ['not when something is planned already', { tasks: TASKS, blocks: [block('later', '16:00')] }, false],
    ['not when no time is free', { tasks: TASKS, appointments: [appointment('12:00', 330)] }, false],
    ['still when the only block is for a task that is not there', { tasks: TASKS, blocks: [block('nobody', '16:00')] }, true],
  ];
  for (const [when, options, isOffered] of offered) {
    it(`is offered ${when}`, async () => assert.equal((await openSession(options)).session.day.canPlanForMe, isOffered));
  }

  it('lays out the rest of today’s run from the card on screen on', async () => {
    const { session, store } = await openSession({ tasks: TASKS, progress: STRONG_DAY });
    await session.alreadyDone();
    await session.day.planForMe();
    assert.deepEqual(await planOf(store), ['12:00 25 urgent', '12:35 60 later']);
    assert.equal(session.getState().dayLine, '');
    assert.deepEqual(logged(store).slice(-2), ['planned “Urgent” for 12:00', 'planned “Later” for 12:35']);
  });

  it('plans for another day what has no time set aside yet, as much as a normal run holds', async () => {
    const more = makeTask({ id: 'more', title: 'More' });
    const { session, store } = await openSession({ tasks: [...TASKS, more], blocks: [block('urgent', '15:00')], progress: STRONG_DAY });
    session.day.show(TOMORROW);
    await session.day.planForMe();
    assert.deepEqual(await planOf(store, TOMORROW), ['08:00 60 later', '09:10 25 more']);
  });

  const leftOver: [string, string, SessionOptions][] = [
    [TODAY, 'One did not fit today. It stays on your list.', { appointments: [appointment('13:00', 270)] }],
    [TODAY, 'Two did not fit today. They stay on your list.', { appointments: [appointment('12:40', 290)] }],
    [TOMORROW, 'One did not fit tomorrow. It stays on your list.', { appointments: [appointment('08:30', 540, TOMORROW)] }],
  ];
  for (const [day, line, options] of leftOver) {
    it(`says “${line}”`, async () => {
      const { session } = await openSession({ tasks: TASKS, progress: STRONG_DAY, ...options });
      session.day.show(day);
      await session.day.planForMe();
      assert.equal(session.getState().dayLine, line);
    });
  }
});

describe('“Plan again from now”', () => {
  const untouched = block('urgent', '09:00', 40);

  it('is offered once a block went by untouched, and for today only', async () => {
    const { session } = await openSession({ tasks: TASKS, blocks: [untouched] });
    assert.equal(session.day.canPlanAgain, true);
    session.day.show(TOMORROW);
    assert.equal(session.day.canPlanAgain, false);
  });

  it('is offered once two things want the same time, and not before', async () => {
    const { session } = await openSession({ tasks: TASKS, blocks: [block('urgent', '14:00')] });
    assert.equal(session.day.canPlanAgain, false);
    await session.day.plan('later', { day: TODAY, time: '14:15', minutes: 30 });
    assert.equal(session.day.canPlanAgain, true);
  });

  it('lays the rest out from the plan as it is at that moment, and leaves a block it does not know', async () => {
    const { session, store } = await openSession({ tasks: TASKS, blocks: [untouched] });
    await store.changeBlocks(TODAY, TODAY, (blocks) => [...blocks, block('Meet Anna', '15:00'), block('later', '16:00', 20)]);
    await session.day.planAgain();
    assert.deepEqual(await planOf(store), ['12:00 40 urgent', '12:50 20 later', '15:00 30 Meet Anna']);
    assert.equal(session.day.canPlanAgain, false);
  });

  it('says when nothing fits, and leaves the task on the list', async () => {
    const { session, store } = await openSession({ tasks: TASKS, blocks: [untouched], appointments: [appointment('12:05', 330)] });
    await session.day.planAgain();
    assert.equal(session.getState().dayLine, 'Nothing more fits today. It all stays on your list.');
    assert.deepEqual(await planOf(store), []);
    assert.equal((await noteOf(store, 'urgent')).done, null);
  });
});

describe('the person’s own appointments', () => {
  it('are added with the time padded and the name trimmed', async () => {
    const { session, store } = await openSession();
    assert.equal(await session.day.addAppointment({ day: TOMORROW, time: '9:05', title: ' Dentist ', minutes: 30 }), true);
    assert.deepEqual(await store.loadAppointments(TODAY, TOMORROW), [{ day: TOMORROW, time: '09:05', title: 'Dentist', minutes: 30 }]);
    assert.deepEqual(rows(session, TOMORROW), ['08:00 free', '09:05 Dentist', '09:45 free']);
  });

  it('need a time of day and a name', async () => {
    const { session } = await openSession();
    assert.equal(await session.day.addAppointment({ ...appointment('later', null) }), false);
    assert.equal(await session.day.addAppointment({ ...appointment('09:05', null), title: '  ' }), false);
    assert.deepEqual(session.getState().appointments, []);
  });

  it('can be taken off, and nothing from a connected calendar can', async () => {
    const [own, theirs] = [appointment('13:00', 60), appointment('15:00', 60)];
    const { session, store } = await openSession({ appointments: [own], outside: { appointments: [theirs], allDay: [] } });
    await session.day.removeAppointment(theirs);
    assert.equal(session.getState().undoLine, null);
    await session.day.removeAppointment(own);
    assert.deepEqual(await store.loadAppointments(TODAY, TODAY), []);
    assert.deepEqual(rows(session), ['12:00 free', '15:00 Team call', '16:10 free']);
  });
});
