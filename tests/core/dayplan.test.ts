import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { minuteOfDay } from '../../src/core/alerts.ts';
import {
  ASSUMED_APPOINTMENT_MINUTES,
  BREATHER_MINUTES,
  LONGEST_SUGGESTED_BLOCK_MINUTES,
  MINUTES_PER_DAY,
  SHORTEST_BLOCK_MINUTES,
  blockMinutes,
  busyStretches,
  endMinute,
  freeStretches,
  hasRoomAt,
  placeTasks,
  planItem,
  suggestedStarts,
  timeOf,
} from '../../src/core/dayplan.ts';
import type { PlanItem, Stretch } from '../../src/core/dayplan.ts';
import { DEFAULT_MINUTES } from '../../src/core/tasks.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { TOMORROW, appointment, asked, at, block, laid, stretch, tasksOf } from './days.ts';

/** Tasks called a, b, c and so on, each to be given exactly this much time. */
const itemsOf = (...minutes: number[]) => tasksOf(...minutes).map((task, index): PlanItem => ({ task, minutes: minutes[index]! }));

/** Stretches as `09:20-10:10`. */
const spans = (stretches: readonly Stretch[]) => stretches.map(({ start, end }) => `${timeOf(start)}-${timeOf(end)}`);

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

describe('hasRoomAt', () => {
  const free = [stretch('09:00', '09:45'), stretch('11:20', '12:00')];
  const starts: [string, string, number, boolean][] = [
    ['has it from the beginning of a free stretch to its end', '11:20', 40, true],
    ['has none for a minute more than that', '11:20', 41, false],
    ['has it in the middle of one', '09:20', 25, true],
    ['has none in the time that is taken', '10:00', 15, false],
  ];
  for (const [what, start, minutes, hasRoom] of starts) {
    it(what, () => assert.equal(hasRoomAt(at(start), minutes, free), hasRoom));
  }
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
