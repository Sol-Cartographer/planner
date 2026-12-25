import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { blockAlerts } from '../../src/core/alerts.ts';
import { nextAnchor } from '../../src/core/anchor.ts';
import { MINUTES_PER_DAY, busyStretches, placeTasks, planItem, timeOf } from '../../src/core/dayplan.ts';
import { blocksAsAppointments, currentBlock, dayRows, tasksToReplan, untouchedBlocks } from '../../src/core/dayrows.ts';
import type { DayInput, DayRow } from '../../src/core/dayrows.ts';
import { deferTask, putAway, receiveWaiting } from '../../src/core/tasks.ts';
import type { Block, Task } from '../../src/core/types.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { TOMORROW, appointment, asked, at, block, laid, tasksOf } from './days.ts';

const YESTERDAY = '2026-12-14';

/** The rows of a day as `09:30 Team call`, `14:00-14:45 task (ahead)` or `10:40-13:50 free`. */
function lines(rows: readonly DayRow[]): string[] {
  return rows.map((row) => {
    const clock = row.end === null ? timeOf(row.start) : `${timeOf(row.start)}-${timeOf(row.end)}`;
    if (row.kind === 'appointment') return `${clock} ${row.appointment.title}`;
    return row.kind === 'block' ? `${clock} ${row.task.id} (${row.standing})` : `${clock} free`;
  });
}

describe('dayRows', () => {
  const EMPTY_DAY: DayInput = {
    day: TODAY,
    appointments: [],
    outside: [],
    blocks: [],
    tasks: [],
    from: at('09:00'),
    until: at('17:30'),
    now: null,
  };
  const rowsOf = (day: Partial<DayInput>) => dayRows({ ...EMPTY_DAY, ...day });
  const linesOf = (day: Partial<DayInput>) => lines(rowsOf(day));

  it('is one free stretch when nothing is on the day', () => {
    assert.deepEqual(rowsOf({}), [{ kind: 'free', start: at('09:00'), end: at('17:30') }]);
  });

  it('lists everything in the order it comes, with the free stretches between', () => {
    const rows = linesOf({
      appointments: [appointment('13:00', 60, 'Lunch with Sam'), appointment('09:30', null)],
      outside: [appointment('16:00', 30, 'Physio')],
      blocks: [block('14:30', 45, 'b'), block('10:50', 25, 'a')],
      tasks: tasksOf(25, 45),
    });
    assert.deepEqual(rows, [
      '09:00-09:20 free',
      '09:30 Team call',
      '10:10-10:40 free',
      '10:50-11:15 a (ahead)',
      '11:25-12:50 free',
      '13:00-14:00 Lunch with Sam',
      '14:30-15:15 b (ahead)',
      '15:25-15:50 free',
      '16:00-16:30 Physio',
      '16:40-17:30 free',
    ]);
  });

  it('says of each row what a screen needs to draw it', () => {
    const call = appointment('09:30', null);
    const physio = appointment('11:00', 30, 'Physio');
    const planned = block('12:10', 25);
    const task = makeTask();
    const rows = rowsOf({ appointments: [call], outside: [physio], blocks: [planned], tasks: [task], now: at('10:15'), until: at('12:35') });
    assert.deepEqual(rows, [
      { kind: 'appointment', start: at('09:30'), end: null, appointment: call, outside: false, past: true },
      { kind: 'free', start: at('10:15'), end: at('10:50') },
      { kind: 'appointment', start: at('11:00'), end: at('11:30'), appointment: physio, outside: true, past: false },
      { kind: 'free', start: at('11:40'), end: at('12:00') },
      { kind: 'block', start: at('12:10'), end: at('12:35'), block: planned, task, standing: 'ahead' },
    ]);
  });

  it('holds only what is on this day', () => {
    const rows = linesOf({
      appointments: [appointment('10:00', 30, 'Yesterday', YESTERDAY)],
      outside: [appointment('11:00', 30, 'Tomorrow', TOMORROW)],
      blocks: [block('12:00', 25, 'task', TOMORROW)],
      tasks: [makeTask()],
    });
    assert.deepEqual(rows, ['09:00-17:30 free']);
  });

  it('shows what lies outside the planned part, and offers no time there', () => {
    const rows = linesOf({ appointments: [appointment('07:00', 30, 'Swim'), appointment('19:00', 60, 'Choir')] });
    assert.deepEqual(rows, ['07:00-07:30 Swim', '09:00-17:30 free', '19:00-20:00 Choir']);
  });

  it('shows both of two appointments that overlap, and plans over neither', () => {
    const rows = linesOf({ appointments: [appointment('10:00', 60, 'One'), appointment('10:30', 60, 'Other')] });
    assert.deepEqual(rows, ['09:00-09:50 free', '10:00-11:00 One', '10:30-11:30 Other', '11:40-17:30 free']);
  });

  it('puts an appointment before a block that starts with it', () => {
    const rows = linesOf({ blocks: [block('10:00', 25)], tasks: [makeTask()], appointments: [appointment('10:00', 30)], until: at('10:40') });
    assert.deepEqual(rows, ['09:00-09:50 free', '10:00-10:30 Team call', '10:00-10:25 task (ahead)']);
  });

  it('leaves out an appointment or a block whose time cannot be read', () => {
    const rows = linesOf({ appointments: [appointment('noon', 30)], blocks: [block('25:00', 30)], tasks: [makeTask()] });
    assert.deepEqual(rows, ['09:00-17:30 free']);
  });

  it('calls an appointment past once its end has come, taken or given', () => {
    const past = (minutes: number | null, now: string | null) =>
      rowsOf({ appointments: [appointment('10:00', minutes)], now: now === null ? null : at(now) }).some((row) => row.kind === 'appointment' && row.past);
    assert.equal(past(45, '10:44'), false);
    assert.equal(past(45, '10:45'), true);
    assert.equal(past(null, '10:29'), false);
    assert.equal(past(null, '10:30'), true);
    assert.equal(past(45, null), false);
  });

  describe('free time', () => {
    it('begins now, on the next five-minute mark', () => {
      assert.deepEqual(linesOf({ now: at('11:03') }), ['11:05-17:30 free']);
    });

    it('begins with the planned part when that is still to come, and on any other day', () => {
      assert.deepEqual(linesOf({ now: at('07:00') }), ['09:00-17:30 free']);
      assert.deepEqual(linesOf({ now: null }), ['09:00-17:30 free']);
    });

    it('is gone once the planned part is over', () => {
      assert.deepEqual(linesOf({ now: at('17:30') }), []);
      assert.deepEqual(linesOf({ now: at('22:00') }), []);
    });
  });

  describe('where a block stands', () => {
    const standing = (now: string | null, task: Partial<Task> = {}) => {
      const rows = rowsOf({ blocks: [block('14:00', 45)], tasks: [makeTask(task)], now: now === null ? null : at(now) });
      return rows.flatMap((row) => (row.kind === 'block' ? [row.standing] : []));
    };

    it('is ahead until its time, and on any other day', () => {
      assert.deepEqual(standing('13:59'), ['ahead']);
      assert.deepEqual(standing(null), ['ahead']);
    });

    it('is now from its first minute to its last', () => {
      assert.deepEqual(standing('14:00'), ['now']);
      assert.deepEqual(standing('14:44'), ['now']);
    });

    it('is gone afterwards when the task was not started that day', () => {
      assert.deepEqual(standing('14:45'), ['gone']);
      assert.deepEqual(standing('14:45', { lastStarted: YESTERDAY }), ['gone']);
    });

    it('is worked afterwards when the task was started that day, or since', () => {
      assert.deepEqual(standing('14:45', { lastStarted: TODAY }), ['worked']);
      assert.deepEqual(standing('14:45', { lastStarted: TOMORROW }), ['worked']);
    });

    it('is done whatever the time once the task is finished, also when that was earlier than planned', () => {
      for (const now of [null, '11:00', '14:20', '16:00']) assert.deepEqual(standing(now, { done: TODAY }), ['done']);
      assert.deepEqual(standing(null, { done: TOMORROW }), ['done']);
    });

    it('is done as well when the task was finished only for this time, after the block had begun', () => {
      const away = { comesBack: 'every week', reviewOn: '2026-12-22' };
      assert.deepEqual(standing('14:20', { ...away, lastDone: `${TODAY}T14:10:00` }), ['done']);
      assert.deepEqual(standing('16:00', { ...away, lastDone: `${TOMORROW}T00:10:00` }), ['done']);
    });

    it('is ahead when it was set aside for another go on the same day', () => {
      assert.deepEqual(standing('11:00', { comesBack: 'every day', lastDone: `${TODAY}T08:14:00` }), ['ahead']);
    });
  });

  it('frees the time that was left for a task which is done for this time and away', () => {
    const task = makeTask({ comesBack: 'every week', lastDone: `${TODAY}T08:14:00`, reviewOn: '2026-12-22' });
    assert.deepEqual(linesOf({ blocks: [block('14:00', 45)], tasks: [task] }), ['09:00-17:30 free']);
  });

  it('frees the time of a block whose task was finished before that day', () => {
    assert.deepEqual(linesOf({ blocks: [block('14:00', 45)], tasks: [makeTask({ done: YESTERDAY })] }), ['09:00-17:30 free']);
  });

  it('keeps a block in its place when its task was finished earlier the same day', () => {
    const rows = linesOf({ blocks: [block('14:00', 45)], tasks: [makeTask({ done: TODAY })], now: at('11:00') });
    assert.deepEqual(rows, ['11:00-13:50 free', '14:00-14:45 task (done)', '14:55-17:30 free']);
  });

  it('frees the time of a block whose task is not there any more', () => {
    assert.deepEqual(linesOf({ blocks: [block('14:00', 45, 'deleted')], tasks: [makeTask()] }), ['09:00-17:30 free']);
  });

  it('frees the time of a block whose task was put off past that day, or waits on someone', () => {
    for (const task of [makeTask({ reviewOn: TOMORROW }), makeTask({ waitingOn: 'Sam' })]) {
      assert.deepEqual(linesOf({ blocks: [block('14:00', 45)], tasks: [task] }), ['09:00-17:30 free']);
    }
  });

  describe('what was worked on', () => {
    const away: Partial<Task>[] = [{ reviewOn: TOMORROW }, { waitingOn: 'Sam' }];
    const started = (task: Partial<Task>) => [makeTask({ ...task, lastStarted: TODAY, starts: 1 })];

    it('stays on the day when its task was put off since, or waits on someone', () => {
      for (const task of away) {
        assert.deepEqual(linesOf({ blocks: [block('09:00', 60)], tasks: started(task), now: at('11:00') }), [
          '09:00-10:00 task (worked)',
          '11:00-17:30 free',
        ]);
      }
    });

    it('takes no time from anything ahead then, not even a breather', () => {
      const atItsEnd = (task: Partial<Task>) => linesOf({ blocks: [block('09:00', 60)], tasks: started(task), now: at('10:00') });
      for (const task of away) assert.deepEqual(atItsEnd(task), ['09:00-10:00 task (worked)', '10:00-17:30 free']);
      assert.deepEqual(atItsEnd({}), ['09:00-10:00 task (worked)', '10:10-17:30 free']);
    });

    it('stays without the block its task still had ahead', () => {
      for (const task of away) {
        const day = { blocks: [block('09:00', 60), block('14:00', 60)], tasks: started(task), now: at('11:00') };
        assert.deepEqual(linesOf(day), ['09:00-10:00 task (worked)', '11:00-17:30 free']);
        assert.deepEqual(tasksToReplan(day.blocks, day.tasks, TODAY, day.now), []);
      }
    });

    it('does not bring back a block that went by untouched', () => {
      for (const task of away) assert.deepEqual(linesOf({ blocks: [block('09:00', 60)], tasks: [makeTask(task)], now: at('11:00') }), ['11:00-17:30 free']);
    });
  });

  it('counts a block on the day its task comes back', () => {
    const rows = linesOf({ day: TOMORROW, blocks: [block('14:00', 45, 'task', TOMORROW)], tasks: [makeTask({ reviewOn: TOMORROW })] });
    assert.deepEqual(rows, ['09:00-13:50 free', '14:00-14:45 task (ahead)', '14:55-17:30 free']);
  });

  it('shows both blocks of a task that has two', () => {
    const rows = linesOf({ blocks: [block('10:00', 60), block('14:00', 60)], tasks: [makeTask({ lastStarted: TODAY })], now: at('12:00') });
    assert.deepEqual(rows, ['10:00-11:00 task (worked)', '12:00-13:50 free', '14:00-15:00 task (ahead)', '15:10-17:30 free']);
  });

  it('ends a late block at midnight', () => {
    const rows = linesOf({ blocks: [block('23:50', 45)], tasks: [makeTask()], from: at('23:00'), until: MINUTES_PER_DAY });
    assert.deepEqual(rows, ['23:00-23:40 free', '23:50-24:00 task (ahead)']);
  });

  it('is the same on the days the clocks change as on any other', () => {
    const on = (day: string) =>
      linesOf({
        day,
        appointments: [appointment('02:30', 45, 'Night train', day), appointment('09:30', null, 'Team call', day)],
        blocks: [block('01:30', 60, 'a', day), block('10:30', 25, 'b', day)],
        tasks: tasksOf(60, 25),
        from: 0,
        now: at('02:10'),
      });
    const ordinary = on(TODAY);
    assert.ok(ordinary.includes('03:25-09:20 free'));
    for (const day of ['2026-03-08', '2026-03-29', '2026-10-25', '2026-11-01']) assert.deepEqual(on(day), ordinary);
  });
});

describe('currentBlock', () => {
  const tasks = tasksOf(25, 25);
  const current = (blocks: readonly Block[], now: string, among: readonly Task[] = tasks) => currentBlock(blocks, among, TODAY, at(now));

  it('is the block whose time it is, from its first minute to its last', () => {
    const only = block('14:00', 45, 'a');
    assert.equal(current([only], '13:59'), null);
    assert.equal(current([only], '14:00'), only);
    assert.equal(current([only], '14:44'), only);
    assert.equal(current([only], '14:45'), null);
  });

  it('is the one that started last when two overlap, whatever order they are in', () => {
    const [early, late] = [block('14:00', 60, 'a'), block('14:30', 60, 'b')];
    assert.equal(current([late, early], '14:45'), late);
    assert.equal(current([early, late], '14:45'), late);
    assert.equal(current([late, early], '14:15'), early);
  });

  it('passes over a task that cannot be worked on, one that is not there any more, and another day', () => {
    const among = [
      makeTask({ id: 'open' }),
      makeTask({ id: 'finished', done: TODAY }),
      makeTask({ id: 'put off', reviewOn: TOMORROW }),
      makeTask({ id: 'waiting', waitingOn: 'Sam' }),
    ];
    const open = block('14:00', 60, 'open');
    const others = ['finished', 'put off', 'waiting', 'deleted'].map((id) => block('14:10', 60, id));
    assert.equal(current([open, ...others, block('14:20', 60, 'open', TOMORROW)], '14:30', among), open);
  });
});

describe('untouchedBlocks', () => {
  it('is the blocks that went by without the task being started that day or finished, in order', () => {
    const tasks = [
      makeTask({ id: 'untouched' }),
      makeTask({ id: 'older', lastStarted: YESTERDAY }),
      makeTask({ id: 'started', lastStarted: TODAY }),
      makeTask({ id: 'finished', done: TODAY }),
      makeTask({ id: 'put off', reviewOn: TOMORROW }),
      makeTask({ id: 'waiting', waitingOn: 'Sam' }),
    ];
    const blocks = [
      block('08:00', 25, 'put off'),
      block('08:30', 25, 'waiting'),
      block('11:00', 25, 'older'),
      block('09:00', 25, 'untouched'),
      block('09:30', 25, 'started'),
      block('10:00', 25, 'finished'),
      block('10:30', 25, 'deleted'),
      block('11:45', 25, 'untouched'),
      block('15:00', 25, 'untouched'),
      block('08:00', 25, 'untouched', YESTERDAY),
    ];
    assert.deepEqual(laid(untouchedBlocks(blocks, tasks, TODAY, at('12:00'))), ['09:00-09:25 untouched', '11:00-11:25 older']);
  });
});

describe('tasksToReplan', () => {
  const tasks = [
    makeTask({ id: 'untouched' }),
    makeTask({ id: 'worked', lastStarted: TODAY }),
    makeTask({ id: 'finished', done: TODAY }),
    makeTask({ id: 'put off', reviewOn: TOMORROW }),
    makeTask({ id: 'waiting', waitingOn: 'Sam' }),
    makeTask({ id: 'now' }),
    makeTask({ id: 'ahead' }),
  ];
  const again = (blocks: readonly Block[]) => asked(tasksToReplan(blocks, tasks, TODAY, at('12:00')));

  it('is the tasks of the untouched blocks and of those still ahead, in the order they were planned', () => {
    const blocks = [
      block('15:00', 25, 'ahead'),
      block('11:45', 25, 'now'),
      block('10:00', 25, 'worked'),
      block('11:00', 25, 'deleted'),
      block('09:00', 25, 'untouched'),
      block('16:00', 25, 'finished'),
      block('16:30', 25, 'put off'),
      block('17:00', 25, 'waiting'),
      block('14:00', 25, 'worked', TOMORROW),
    ];
    assert.deepEqual(again(blocks), ['untouched 25', 'ahead 25']);
  });

  it('keeps the length of each block, whatever Focus would suggest for the task', () => {
    assert.deepEqual(again([block('09:00', 120, 'untouched'), block('15:00', 37, 'ahead')]), ['untouched 120', 'ahead 37']);
  });

  it('names a task with two blocks once, where the first of them was, with the longer of the two', () => {
    const blocks = [block('09:00', 25, 'untouched'), block('14:00', 25, 'ahead'), block('15:00', 90, 'untouched')];
    assert.deepEqual(again(blocks), ['untouched 90', 'ahead 25']);
    assert.deepEqual(again([block('09:00', 90, 'untouched'), block('15:00', 25, 'untouched')]), ['untouched 90']);
  });

  it('names a task that was worked on and has another block ahead, as long as the one ahead', () => {
    assert.deepEqual(again([block('09:00', 90, 'worked'), block('15:00', 25, 'worked')]), ['worked 25']);
  });

  it('lets a morning that did not happen be laid out again from now, at the lengths it had', () => {
    const three = tasksOf(240, 25, 25);
    const lunch = busyStretches([appointment('13:00', 60, 'Lunch with Sam')], []);
    const [long, ...short] = three.map(planItem);
    const morning = placeTasks([{ ...long!, minutes: 90 }, ...short], lunch, TODAY, at('09:00'), at('17:30')).blocks;
    assert.deepEqual(laid(morning), ['09:00-10:30 a', '10:40-11:05 b', '11:15-11:40 c']);

    const later = placeTasks(tasksToReplan(morning, three, TODAY, at('12:12')), lunch, TODAY, at('12:12'), at('17:30'));
    assert.deepEqual(laid(later.blocks), ['14:10-15:40 a', '12:15-12:40 b', '15:50-16:15 c']);
  });
});

describe('a task that is put off and comes back', () => {
  const planned = [block('14:00', 45, 'Tax upload')];
  const sam = makeTask({ id: 'Send the invoice', title: 'Send the invoice' });
  const tax = makeTask({ id: 'Tax upload', title: 'Tax upload' });

  /** Everything the day says about that block at one moment: its row, whether it is the one of now, the ping, the line above, and planning again. */
  function said(task: Task, now: string) {
    const tasks = [sam, task];
    const day = { day: TODAY, appointments: [], outside: [], blocks: planned, tasks, from: at('09:00'), until: at('17:30'), now: at(now) };
    return {
      rows: lines(dayRows(day)),
      current: currentBlock(planned, tasks, TODAY, at(now)),
      ping: blockAlerts(planned, tasks, new Set()).map((alert) => alert.title),
      anchor: nextAnchor(blocksAsAppointments(planned, tasks), '17:30', TODAY, at(now))?.title,
      again: asked(tasksToReplan(planned, tasks, TODAY, at(now))),
      untouched: untouchedBlocks(planned, tasks, TODAY, at(now)),
    };
  }

  const putOff = putAway(deferTask(tax, TODAY), TODAY);
  const waiting = { ...tax, waitingOn: 'Sam' };

  it('says nothing of it while it is away, before its time, during it and after, and calls the time free', () => {
    for (const task of [putOff, waiting]) {
      for (const now of ['11:00', '14:20', '16:00']) {
        assert.deepEqual(said(task, now), { rows: [`${now}-17:30 free`], current: null, ping: [], anchor: 'your hard stop', again: [], untouched: [] });
      }
    }
  });

  it('says exactly what it said before once it is back, with nothing in the plan touched', () => {
    const before = said(tax, '11:00');
    assert.deepEqual(before.rows, ['11:00-13:50 free', '14:00-14:45 Tax upload (ahead)', '14:55-17:30 free']);
    assert.deepEqual(before.ping, ['Planned for now: Tax upload']);
    assert.equal(before.anchor, 'Tax upload');
    assert.deepEqual(before.again, ['Tax upload 45']);

    // Undo gives the task back as it was; what was waited for arriving clears who it waited on.
    for (const back of [{ ...tax }, receiveWaiting(waiting)]) {
      assert.deepEqual(said(back, '11:00'), before);
      assert.equal(said(back, '14:20').current, planned[0]);
    }
  });
});

describe('blocksAsAppointments', () => {
  it('gives each block its task’s newest title, and leaves out tasks that cannot be worked on or are not there any more', () => {
    const tasks = [
      makeTask({ id: 'Tax upload', title: 'Upload the tax return', reviewOn: TODAY }),
      makeTask({ id: 'finished', done: TODAY }),
      makeTask({ id: 'put off', reviewOn: TOMORROW }),
      makeTask({ id: 'waiting', waitingOn: 'Sam' }),
    ];
    const blocks = [block('14:00', 45, 'Tax upload'), ...['finished', 'put off', 'waiting', 'deleted'].map((id) => block('15:00', 25, id))];
    assert.deepEqual(blocksAsAppointments(blocks, tasks), [{ day: TODAY, time: '14:00', title: 'Upload the tax return', minutes: 45 }]);
  });

  it('goes by the day of each block: a task put off till tomorrow counts tomorrow', () => {
    const tasks = [makeTask({ reviewOn: TOMORROW })];
    const blocks = [block('14:00', 45), block('14:00', 45, 'task', TOMORROW)];
    assert.deepEqual(blocksAsAppointments(blocks, tasks).map((entry) => entry.day), [TOMORROW]);
  });

  it('lets the line that says how long until the next thing count blocks too', () => {
    const planned = blocksAsAppointments([block('10:30', 25)], [makeTask({ title: 'Send the invoice' })]);
    const anchor = nextAnchor([appointment('13:00', null, 'Lunch with Sam'), ...planned], '17:30', TODAY, at('10:00'));
    assert.deepEqual(anchor, { minutes: 30, title: 'Send the invoice', time: '10:30' });
  });
});
