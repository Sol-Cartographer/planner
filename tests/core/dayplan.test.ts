import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { blockAlerts, minuteOfDay } from '../../src/core/alerts.ts';
import { nextAnchor } from '../../src/core/anchor.ts';
import {
  ASSUMED_APPOINTMENT_MINUTES,
  BREATHER_MINUTES,
  LONGEST_SUGGESTED_BLOCK_MINUTES,
  MINUTES_PER_DAY,
  SHORTEST_BLOCK_MINUTES,
  blockMinutes,
  blocksAsAppointments,
  busyStretches,
  currentBlock,
  dayRows,
  endMinute,
  freeStretches,
  placeTasks,
  planItem,
  suggestedStarts,
  tasksToReplan,
  timeOf,
  untouchedBlocks,
} from '../../src/core/dayplan.ts';
import type { DayInput, DayRow, PlanItem, Stretch } from '../../src/core/dayplan.ts';
import { DEFAULT_MINUTES, deferTask, putAway, receiveWaiting } from '../../src/core/tasks.ts';
import type { Appointment, Block, Task } from '../../src/core/types.ts';
import { TODAY, makeTask } from '../helpers.ts';

const YESTERDAY = '2026-12-14';
const TOMORROW = '2026-12-16';

/** The minute a clock time stands for, so that these tests read as times. */
function at(time: string): number {
  const minute = minuteOfDay(time);
  assert.ok(minute !== null, `${time} is not a time`);
  return minute;
}

function stretch(start: string, end: string): Stretch {
  return { start: at(start), end: at(end) };
}

function appointment(time: string, minutes: number | null, title = 'Team call', day = TODAY): Appointment {
  return { day, time, title, minutes };
}

function block(time: string, minutes: number, taskId = 'task', day = TODAY): Block {
  return { day, time, minutes, taskId };
}

/** Tasks called a, b, c and so on, of these lengths. */
function tasksOf(...minutes: Array<number | null>): Task[] {
  return minutes.map((length, index) => {
    const id = String.fromCharCode('a'.charCodeAt(0) + index);
    return makeTask({ id, title: id, minutes: length });
  });
}

/** Tasks called a, b, c and so on, each to be given exactly this much time. */
const itemsOf = (...minutes: number[]) => tasksOf(...minutes).map((task, index): PlanItem => ({ task, minutes: minutes[index]! }));

/** What is to be laid out, as `a 25`. */
const asked = (items: readonly PlanItem[]) => items.map(({ task, minutes }) => `${task.id} ${minutes}`);

/** Stretches as `09:20-10:10`. */
const spans = (stretches: readonly Stretch[]) => stretches.map(({ start, end }) => `${timeOf(start)}-${timeOf(end)}`);

/** Blocks as `09:00-09:25 a`. */
const laid = (blocks: readonly Block[]) => blocks.map((entry) => `${entry.time}-${timeOf(endMinute(entry))} ${entry.taskId}`);

/** The rows of a day as `09:30 Team call`, `14:00-14:45 task (ahead)` or `10:40-13:50 free`. */
function lines(rows: readonly DayRow[]): string[] {
  return rows.map((row) => {
    const clock = row.end === null ? timeOf(row.start) : `${timeOf(row.start)}-${timeOf(row.end)}`;
    if (row.kind === 'appointment') return `${clock} ${row.appointment.title}`;
    return row.kind === 'block' ? `${clock} ${row.task.id} (${row.standing})` : `${clock} free`;
  });
}

describe('timeOf', () => {
  it('writes a minute as the clock shows it', () => {
    assert.equal(timeOf(845), '14:05');
    assert.equal(timeOf(0), '00:00');
    assert.equal(timeOf(9 * 60 + 5), '09:05');
  });

  it('is read back as the same minute, all day long', () => {
    for (let minute = 0; minute < MINUTES_PER_DAY; minute += 1) assert.equal(minuteOfDay(timeOf(minute)), minute);
  });

  it('writes the very end of the day as 24:00', () => {
    assert.equal(timeOf(MINUTES_PER_DAY), '24:00');
  });
});

describe('endMinute', () => {
  it('is the start and the length together', () => {
    assert.equal(endMinute(block('14:00', 45)), at('14:45'));
    assert.equal(endMinute(appointment('09:30', 60)), at('10:30'));
  });

  it('gives an appointment without a length the assumed one', () => {
    assert.equal(endMinute(appointment('09:30', null)), at('09:30') + ASSUMED_APPOINTMENT_MINUTES);
  });

  it('never goes past midnight', () => {
    assert.equal(endMinute(block('23:50', 45)), MINUTES_PER_DAY);
    assert.equal(endMinute(appointment('23:50', null)), MINUTES_PER_DAY);
  });

  it('takes nothing of the day for a time that cannot be read', () => {
    assert.equal(endMinute(appointment('lunchtime', 45)), 0);
  });
});

describe('busyStretches', () => {
  it('leaves a breather on both sides of an appointment', () => {
    assert.deepEqual(spans(busyStretches([appointment('09:30', 45)], [])), ['09:20-10:25']);
  });

  it('takes an appointment without a length to need the assumed one', () => {
    assert.deepEqual(spans(busyStretches([appointment('09:30', null)], [])), ['09:20-10:10']);
  });

  it('leaves a breather on both sides of a block too', () => {
    assert.deepEqual(spans(busyStretches([], [block('14:00', 45)])), ['13:50-14:55']);
  });

  it('joins what overlaps, also when one thing lies wholly inside another', () => {
    const appointments = [appointment('09:00', 180), appointment('10:00', 15), appointment('11:50', 30)];
    assert.deepEqual(spans(busyStretches(appointments, [block('12:25', 25)])), ['08:50-13:00']);
  });

  it('joins what touches, since nothing fits between', () => {
    assert.deepEqual(spans(busyStretches([appointment('09:30', 30)], [block('10:20', 30)])), ['09:20-11:00']);
  });

  it('comes in order, whatever order the lists are in', () => {
    const appointments = [appointment('15:00', 30), appointment('09:00', 30)];
    assert.deepEqual(spans(busyStretches(appointments, [block('12:00', 30)])), ['08:50-09:40', '11:50-12:40', '14:50-15:40']);
  });

  it('stays inside the day at both ends', () => {
    assert.deepEqual(busyStretches([appointment('00:05', 10)], [block('23:50', 30)]), [
      { start: 0, end: 25 },
      { start: at('23:40'), end: MINUTES_PER_DAY },
    ]);
  });

  it('ignores an entry whose time cannot be read', () => {
    assert.deepEqual(busyStretches([appointment('lunchtime', 30)], [block('25:00', 30)]), []);
  });
});

describe('freeStretches', () => {
  const free = (busy: readonly Stretch[], from: string, until: string) => spans(freeStretches(busy, at(from), at(until)));

  it('is the whole span when nothing is taken', () => {
    assert.deepEqual(free([], '09:00', '17:30'), ['09:00-17:30']);
  });

  it('is what lies before, between and after the things that are taken', () => {
    const busy = [stretch('10:00', '11:00'), stretch('13:00', '14:00')];
    assert.deepEqual(free(busy, '09:00', '17:30'), ['09:00-10:00', '11:00-13:00', '14:00-17:30']);
  });

  it('starts on a five-minute mark and leaves the end where it is', () => {
    assert.deepEqual(free([stretch('10:02', '11:01')], '09:03', '12:34'), ['09:05-10:02', '11:05-12:34']);
  });

  it('leaves out what is shorter than the shortest block, counted from the mark', () => {
    assert.equal(SHORTEST_BLOCK_MINUTES, 15);
    assert.deepEqual(free([], '09:00', '09:15'), ['09:00-09:15']);
    assert.deepEqual(free([], '09:00', '09:14'), []);
    assert.deepEqual(free([], '09:03', '09:19'), []);
  });

  it('is empty on a day with no free time', () => {
    assert.deepEqual(free([stretch('08:00', '18:00')], '09:00', '17:30'), []);
  });

  it('is empty when the span ends before it starts, or as it starts', () => {
    assert.deepEqual(free([], '18:00', '17:30'), []);
    assert.deepEqual(free([stretch('10:00', '11:00')], '18:00', '17:30'), []);
    assert.deepEqual(free([], '17:30', '17:30'), []);
  });

  it('minds what reaches over either edge of the span, and not what lies outside it', () => {
    const busy = [stretch('07:00', '08:00'), stretch('08:30', '09:20'), stretch('17:00', '18:00'), stretch('19:00', '20:00')];
    assert.deepEqual(free(busy, '09:00', '17:30'), ['09:20-17:00']);
  });

  it('takes stretches in any order, and overlapping ones', () => {
    const busy = [stretch('13:00', '14:00'), stretch('10:00', '12:00'), stretch('10:30', '11:00')];
    assert.deepEqual(free(busy, '09:00', '15:00'), ['09:00-10:00', '12:00-13:00', '14:00-15:00']);
  });
});

describe('blockMinutes', () => {
  it('gives a dreaded task never started the shortest block, whatever its estimate', () => {
    assert.equal(blockMinutes(makeTask({ flaggedDread: true, minutes: 240 })), SHORTEST_BLOCK_MINUTES);
    assert.equal(blockMinutes(makeTask({ deferrals: 2, minutes: null })), SHORTEST_BLOCK_MINUTES);
  });

  it('gives a dreaded task that was started its length again', () => {
    assert.equal(blockMinutes(makeTask({ flaggedDread: true, starts: 1, minutes: 45 })), 45);
  });

  it('works with the assumed length while nobody has said', () => {
    assert.equal(blockMinutes(makeTask({ minutes: null })), DEFAULT_MINUTES);
  });

  it('stays between the shortest block and the longest suggested', () => {
    assert.equal(blockMinutes(makeTask({ minutes: 5 })), SHORTEST_BLOCK_MINUTES);
    assert.equal(blockMinutes(makeTask({ minutes: 60 })), LONGEST_SUGGESTED_BLOCK_MINUTES);
    assert.equal(blockMinutes(makeTask({ minutes: 240 })), LONGEST_SUGGESTED_BLOCK_MINUTES);
  });

  it('rounds up to five minutes', () => {
    assert.equal(blockMinutes(makeTask({ minutes: 16 })), 20);
    assert.equal(blockMinutes(makeTask({ minutes: 42 })), 45);
    assert.equal(blockMinutes(makeTask({ minutes: 58 })), 60);
  });
});

describe('planItem', () => {
  it('is a task with the time Focus suggests for it', () => {
    const [long, dreaded] = [makeTask({ minutes: 240 }), makeTask({ minutes: 240, flaggedDread: true })];
    assert.deepEqual(planItem(long), { task: long, minutes: LONGEST_SUGGESTED_BLOCK_MINUTES });
    assert.deepEqual(planItem(dreaded), { task: dreaded, minutes: SHORTEST_BLOCK_MINUTES });
  });
});

describe('placeTasks', () => {
  const place = (items: readonly PlanItem[], busy: readonly Stretch[], from: string, until: string) => {
    const { blocks, unplaced } = placeTasks(items, busy, TODAY, at(from), at(until));
    return { laid: laid(blocks), unplaced: asked(unplaced) };
  };

  it('lays tasks one after the other, with a breather between', () => {
    assert.equal(BREATHER_MINUTES, 10);
    assert.deepEqual(place(itemsOf(25, 45, 30), [], '09:00', '17:30'), {
      laid: ['09:00-09:25 a', '09:35-10:20 b', '10:30-11:00 c'],
      unplaced: [],
    });
  });

  it('gives whole blocks of the day asked for', () => {
    const { blocks } = placeTasks(itemsOf(25), [], TOMORROW, at('09:03'), at('17:30'));
    assert.deepEqual(blocks, [{ day: TOMORROW, time: '09:05', minutes: 25, taskId: 'a' }]);
  });

  it('keeps a length set by hand, also a longer one than Focus suggests or one that is off the mark', () => {
    assert.deepEqual(place(itemsOf(120, 37, 25), [], '09:00', '17:30').laid, ['09:00-11:00 a', '11:10-11:47 b', '12:00-12:25 c']);
    assert.deepEqual(place(itemsOf(51), [], '09:00', '09:53').laid, ['09:00-09:51 a']);
  });

  it('keeps clear of what is taken, breathers included', () => {
    const busy = busyStretches([appointment('09:30', 30)], [block('10:50', 30)]);
    assert.deepEqual(place(itemsOf(20, 20, 20), busy, '09:00', '17:30').laid, ['09:00-09:20 a', '10:10-10:30 b', '11:30-11:50 c']);
  });

  it('never lays a block up against one that is there already', () => {
    const busy = busyStretches([], [block('11:00', 30)]);
    assert.deepEqual(place(itemsOf(50), busy, '10:10', '17:30').laid, ['11:40-12:30 a']);
    assert.deepEqual(place(itemsOf(40), busy, '10:10', '17:30').laid, ['10:10-10:50 a']);
  });

  it('puts each task in the first stretch that holds it whole, so a shorter one may come earlier in the day', () => {
    const busy = [stretch('09:20', '10:00')];
    assert.deepEqual(place(itemsOf(60, 15), busy, '09:00', '17:30').laid, ['10:00-11:00 a', '09:00-09:15 b']);
  });

  it('cuts a block to the longest free stretch when none holds it whole, down to five minutes', () => {
    const busy = [stretch('09:23', '10:00'), stretch('10:43', '11:00'), stretch('11:30', '18:00')];
    for (const minutes of [60, 120]) {
      assert.deepEqual(place(itemsOf(minutes), busy, '09:00', '17:30'), { laid: ['10:00-10:40 a'], unplaced: [] });
    }
  });

  it('cuts it to the earlier of two free stretches that are as long', () => {
    const busy = [stretch('09:20', '10:00'), stretch('10:40', '12:00'), stretch('12:40', '18:00')];
    assert.deepEqual(place(itemsOf(60), busy, '09:00', '17:30').laid, ['10:00-10:40 a']);
  });

  it('leaves as much as it can of a length set by hand: not a corner before lunch when the afternoon has more', () => {
    const busy = busyStretches([appointment('13:00', 60, 'Lunch with Sam'), appointment('16:00', 90, 'Physio')], []);
    assert.deepEqual(place(itemsOf(120), busy, '12:15', '17:30').laid, ['14:10-15:50 a']);
  });

  it('gives back what fits nowhere, with its length: ten tasks do not go into two hours', () => {
    const ten = itemsOf(25, 25, 25, 25, 25, 25, 25, 25, 25, 50);
    assert.deepEqual(place(ten, [], '09:00', '11:00'), {
      laid: ['09:00-09:25 a', '09:35-10:00 b', '10:10-10:35 c', '10:45-11:00 d'],
      unplaced: ['e 25', 'f 25', 'g 25', 'h 25', 'i 25', 'j 50'],
    });
  });

  it('places nothing on a day with no free time, or in a span that ends before it starts', () => {
    assert.deepEqual(place(itemsOf(25, 15), [stretch('08:00', '18:00')], '09:00', '17:30'), { laid: [], unplaced: ['a 25', 'b 15'] });
    assert.deepEqual(place(itemsOf(25, 15), [], '18:00', '17:30'), { laid: [], unplaced: ['a 25', 'b 15'] });
  });

  it('minds an appointment that reaches over the edge of the planned part', () => {
    const busy = busyStretches([appointment('08:30', 60), appointment('17:20', 60)], []);
    assert.deepEqual(place(itemsOf(60), busy, '09:00', '17:30').laid, ['09:40-10:40 a']);
    assert.deepEqual(place(itemsOf(60), busy, '16:30', '17:30').laid, ['16:30-17:10 a']);
  });

  it('stops at midnight', () => {
    const { blocks } = placeTasks(itemsOf(60), [], TODAY, at('23:30'), MINUTES_PER_DAY);
    assert.deepEqual(laid(blocks), ['23:30-24:00 a']);
  });

  it('has nothing to lay out for no tasks', () => {
    assert.deepEqual(place([], [], '09:00', '17:30'), { laid: [], unplaced: [] });
  });
});

/** Random numbers that come out the same on every run, so that a failure can be looked into (mulberry32). */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

describe('laying out many random days', () => {
  const RANDOM_DAYS = 3000;
  const random = seededRandom(20261224);
  const below = (limit: number) => Math.floor(random() * limit);
  const several = <Thing>(limit: number, make: (index: number) => Thing) => Array.from({ length: below(limit) }, (_, index) => make(index));
  const anyTime = () => timeOf(below(MINUTES_PER_DAY));

  const randomDay = () => {
    const from = below(MINUTES_PER_DAY);
    return {
      appointments: several(7, () => appointment(anyTime(), below(4) === 0 ? null : 5 + below(180))),
      blocks: several(5, () => block(anyTime(), 5 + below(120))),
      items: several(12, (index): PlanItem => {
        const task = makeTask({ id: `task ${index}`, minutes: below(5) === 0 ? null : 5 + below(475), flaggedDread: below(4) === 0 });
        // One in three has a length that was set by hand, and that can be anything.
        return below(3) === 0 ? { task, minutes: 1 + below(240) } : planItem(task);
      }),
      from,
      // One time in ten the span ends before it starts, as it does once the day is over.
      until: below(10) === 0 ? below(from + 1) : from + below(MINUTES_PER_DAY + 1 - from),
    };
  };
  /** Each with itself written out, for the message when it fails. */
  const days = Array.from({ length: RANDOM_DAYS }, randomDay).map((day) => ({ ...day, about: JSON.stringify(day) }));

  /** Which minutes of the day are taken, marked one by one: slow, and too plain to be wrong. */
  function takenMinutes(day: (typeof days)[number]): boolean[] {
    const taken = new Array<boolean>(MINUTES_PER_DAY).fill(false);
    const mark = (from: number, to: number) => {
      for (let minute = Math.max(0, from); minute < Math.min(MINUTES_PER_DAY, to); minute += 1) taken[minute] = true;
    };
    for (const { time, minutes } of [...day.appointments, ...day.blocks]) mark(at(time) - 10, at(time) + (minutes ?? 30) + 10);
    return taken;
  }

  it('takes exactly the minutes that marking them one by one takes, in stretches that stand apart', () => {
    for (const day of days) {
      const busy = busyStretches(day.appointments, day.blocks);
      const taken = takenMinutes(day);
      const isCovered = (minute: number) => busy.some(({ start, end }) => minute >= start && minute < end);
      assert.ok(taken.every((isTaken, minute) => isTaken === isCovered(minute)), day.about);
      busy.slice(1).forEach((later, index) => assert.ok(later.start > busy[index]!.end, day.about));
    }
  });

  it('finds exactly the free stretches that looking minute by minute finds', () => {
    for (const day of days) {
      const taken = takenMinutes(day);
      const found: Stretch[] = [];
      for (let minute = day.from; minute < day.until; minute += 1) {
        if (taken[minute]) continue;
        const start = minute;
        while (minute < day.until && !taken[minute]) minute += 1;
        const onTheMark = start + ((5 - (start % 5)) % 5);
        if (minute - onTheMark >= 15) found.push({ start: onTheMark, end: minute });
      }
      assert.deepEqual(freeStretches(busyStretches(day.appointments, day.blocks), day.from, day.until), found, day.about);
    }
  });

  it('never lays a block over anything taken, or outside the span, and starts each on a five-minute mark', () => {
    for (const day of days) {
      const busy = busyStretches(day.appointments, day.blocks);
      for (const { time, minutes } of placeTasks(day.items, busy, TODAY, day.from, day.until).blocks) {
        const [start, end] = [at(time), at(time) + minutes];
        assert.ok(start >= day.from && end <= day.until, `outside the span: ${day.about}`);
        assert.ok(busy.every((other) => end <= other.start || start >= other.end), `over something taken: ${day.about}`);
        assert.equal(start % 5, 0, `off the mark: ${day.about}`);
      }
    }
  });

  it('never lays anything back to back: ten minutes lie between a new block and whatever else is on the day', () => {
    for (const day of days) {
      const { blocks } = placeTasks(day.items, busyStretches(day.appointments, day.blocks), TODAY, day.from, day.until);
      const onTheDay = [...day.appointments, ...day.blocks, ...blocks];
      for (const laidOut of blocks) {
        for (const other of onTheDay) {
          if (other === laidOut) continue;
          const isApart = at(laidOut.time) >= endMinute(other) + 10 || endMinute(laidOut) + 10 <= at(other.time);
          assert.ok(isApart, `${laidOut.time} and ${other.time} in ${day.about}`);
        }
      }
    }
  });

  it('gives every task one block or gives it back, and gives back none while there is still room', () => {
    for (const day of days) {
      const busy = busyStretches(day.appointments, day.blocks);
      const { blocks, unplaced } = placeTasks(day.items, busy, TODAY, day.from, day.until);
      const names = (items: readonly PlanItem[]) => items.map(({ task }) => task.id);
      assert.deepEqual([...blocks.map((entry) => entry.taskId), ...names(unplaced)], names(day.items), day.about);
      const left = freeStretches([...busy, ...busyStretches([], blocks)], day.from, day.until);
      if (unplaced.length > 0) assert.deepEqual(left, [], day.about);
    }
  });

  it('makes a block as long as was asked, or else as long as the longest stretch that was still free allows', () => {
    for (const day of days) {
      const busy = busyStretches(day.appointments, day.blocks);
      const { blocks } = placeTasks(day.items, busy, TODAY, day.from, day.until);
      blocks.forEach(({ minutes }, index) => {
        const free = freeStretches([...busy, ...busyStretches([], blocks.slice(0, index))], day.from, day.until);
        const longest = Math.max(...free.map(({ start, end }) => end - start));
        const wanted = day.items[index]!.minutes;
        assert.equal(minutes, wanted <= longest ? wanted : longest - (longest % 5), day.about);
      });
    }
  });
});

describe('suggestedStarts', () => {
  const offered = (minutes: number, free: readonly Stretch[], limit?: number) => suggestedStarts(minutes, free, limit).map(timeOf);

  it('offers the earliest start, then full hours at least an hour and a half apart', () => {
    assert.deepEqual(offered(30, [stretch('09:05', '17:30')]), ['09:05', '11:00', '13:00']);
  });

  it('also offers the beginning of a later free stretch', () => {
    const free = [stretch('09:00', '09:45'), stretch('11:20', '11:55'), stretch('14:10', '17:00')];
    assert.deepEqual(offered(30, free), ['09:00', '11:20', '14:10']);
  });

  it('counts an hour and a half from the last start offered, and that is enough', () => {
    assert.deepEqual(offered(15, [stretch('09:30', '10:00'), stretch('10:55', '11:55')]), ['09:30', '11:00']);
  });

  it('offers only starts that leave time for all of it', () => {
    assert.deepEqual(offered(60, [stretch('09:00', '09:45'), stretch('10:10', '11:10'), stretch('13:00', '13:55')]), ['10:10']);
    assert.deepEqual(offered(60, [stretch('09:00', '12:00')]), ['09:00', '11:00']);
    assert.deepEqual(offered(61, [stretch('09:00', '12:00')]), ['09:00']);
  });

  it('offers no more than it is asked for', () => {
    const free = [stretch('09:00', '17:30')];
    assert.deepEqual(offered(30, free, 1), ['09:00']);
    assert.deepEqual(offered(30, free, 5), ['09:00', '11:00', '13:00', '15:00', '17:00']);
    assert.deepEqual(offered(30, free, 0), []);
  });

  it('offers a start once, also when a stretch begins on the hour', () => {
    assert.deepEqual(offered(15, [stretch('09:00', '09:30'), stretch('11:00', '11:30')]), ['09:00', '11:00']);
  });

  it('offers nothing when it fits nowhere', () => {
    assert.deepEqual(offered(90, [stretch('09:00', '10:00')]), []);
    assert.deepEqual(offered(15, []), []);
  });
});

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
