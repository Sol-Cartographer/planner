import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dayRows } from '../../src/core/dayplan.ts';
import type { DayInput, DayRow } from '../../src/core/dayplan.ts';
import type { Task } from '../../src/core/types.ts';
import {
  calendarDays,
  dayName,
  daySentence,
  lengthChoices,
  lengthName,
  lengthOfRow,
  longDate,
  noRoomLine,
  placeOf,
  rowHeight,
  slotText,
  taskNote,
} from '../../src/ui/dayformat.ts';
import type { Place } from '../../src/ui/dayformat.ts';
import { TODAY, makeTask } from '../helpers.ts';

const NOON = 12 * 60;

type Entry = Exclude<DayRow, { kind: 'free' }>;

/** Today's rows, planned from 08:00 to 17:30, at noon unless told otherwise. */
const rowsOf = (day: Partial<DayInput>): DayRow[] =>
  dayRows({ day: TODAY, appointments: [], outside: [], blocks: [], tasks: [makeTask()], from: 480, until: 1050, now: NOON, ...day });

const call = (time: string, minutes: number | null) => ({ day: TODAY, time, title: 'Call', minutes });
const block = (time: string, minutes: number) => ({ day: TODAY, time, minutes, taskId: 'task' });

describe('days', () => {
  it('are fourteen, from today on', () => {
    const days = calendarDays('2026-12-24');
    assert.equal(days.length, 14);
    assert.deepEqual([days[0], days.at(-1)], ['2026-12-24', '2027-01-06']);
  });

  const names: [string, string, string][] = [
    ['2026-12-24', 'Today', 'Thursday 24 December'],
    ['2026-12-25', 'Tomorrow', 'Friday 25 December'],
    ['2026-12-26', 'Sat 26', 'Saturday 26 December'],
    ['2027-01-01', 'Fri 1', 'Friday 1 January'],
  ];
  for (const [day, name, date] of names) {
    it(`are called ${name} on a key and ${date} in full`, () => {
      assert.equal(dayName(day, '2026-12-24'), name);
      assert.equal(longDate(day), date);
    });
  }
});

describe('lengths', () => {
  const names: [number, string][] = [
    [5, '5'],
    [45, '45'],
    [60, '1 h'],
    [90, '1 h 30'],
  ];
  for (const [minutes, name] of names) {
    it(`put ${minutes} minutes on a key as ${name}`, () => assert.equal(lengthName(minutes), name));
  }

  it('hold the one chosen among the others, in order', () => {
    assert.deepEqual(lengthChoices(null), [15, 30, 45, 60, 90]);
    assert.deepEqual(lengthChoices(30), [15, 30, 45, 60, 90]);
    assert.deepEqual(lengthChoices(25), [15, 25, 30, 45, 60, 90]);
  });

  it('give a planned time its end', () => {
    assert.equal(slotText({ day: TODAY, time: '14:00', minutes: 45 }, TODAY), 'Today, 14:00 to 14:45');
  });
});

describe('the line under a task’s title', () => {
  const list = (done: boolean) => makeTask({ miniTasks: [{ text: 'Charger', done }, { text: 'Shirts', done: false }] });

  const notes: [string, Task, boolean, string][] = [
    ['how far along its list is', list(true), true, '1 of 2 mini tasks'],
    ['the first on its list while nothing is ticked', list(false), true, 'Charger'],
    ['the next on its list when the person does without mini tasks', list(true), false, 'Shirts'],
    ['its step when it has no list', makeTask({ step: 'Open the file.' }), true, 'Open the file.'],
  ];
  for (const [what, task, withMinis, note] of notes) {
    it(`is ${what}`, () => assert.equal(taskNote(task, withMinis), note));
  }
});

describe('where a row lies from now', () => {
  const places: [string, Partial<DayInput>, Place][] = [
    ['an appointment that is over', { appointments: [call('11:00', 60)] }, 'behind'],
    ['an appointment that has begun', { appointments: [call('11:30', 60)] }, 'on'],
    ['an appointment still to come', { appointments: [call('12:05', 60)] }, 'ahead'],
    ['a block that is over', { blocks: [block('11:00', 60)] }, 'behind'],
    ['a block that has begun', { blocks: [block('11:30', 60)] }, 'on'],
    ['a block that was finished early', { blocks: [block('11:30', 60)], tasks: [makeTask({ done: TODAY })] }, 'ahead'],
    ['free time from now on', { until: NOON + 60 }, 'on'],
    ['free time from the next mark on', { now: NOON - 4 }, 'on'],
    ['free time after a breather', { appointments: [call('11:00', 60)] }, 'ahead'],
    ['anything on another day', { now: null, appointments: [call('08:00', 60)] }, 'ahead'],
  ];
  for (const [what, day, place] of places) {
    it(`is ${place} for ${what}`, () => {
      const row = rowsOf(day).find(({ kind }) => what.startsWith('free') === (kind === 'free')) as DayRow;
      assert.equal(placeOf(row, day.now === undefined ? NOON : day.now), place);
    });
  }
});

describe('how long a row takes', () => {
  const only = (day: Partial<DayInput>) => rowsOf(day).find((row) => row.kind !== 'free') as Entry;
  const planned = only({ blocks: [block('14:00', 45)] });
  const booked = only({ appointments: [call('14:00', 45)] });
  const unsaid = only({ appointments: [call('14:00', null)] });

  const lengths: [string, Entry, Place, boolean, string][] = [
    ['its length', planned, 'ahead', true, '45 min'],
    ['when it ends, while it is on', planned, 'on', true, 'until 14:45'],
    ['nothing when nobody has said', unsaid, 'on', true, ''],
    ['nothing for a task when lengths are switched off', planned, 'ahead', false, ''],
    ['its length for an appointment all the same', booked, 'ahead', false, '45 min'],
  ];
  for (const [what, row, place, showsTaskLengths, length] of lengths) {
    it(`is said as ${what}`, () => assert.equal(lengthOfRow(row, place, showsTaskLengths), length));
  }
});

describe('the sentence about a day', () => {
  const sentences: [string, Partial<DayInput>, string][] = [
    ['an empty day', {}, 'Nothing has a time. An empty day is a good day.'],
    ['a day with something in it and time left', { appointments: [call('13:00', 60)] }, ''],
    ['a day that is full', { appointments: [call('12:05', 330)] }, 'This day has no room left. Nothing more has to fit in it.'],
    ['an evening with something still to come', { now: 1080, appointments: [call('19:00', 60)] }, 'This day has no room left. Nothing more has to fit in it.'],
    ['a day past its hard stop', { now: 1080, appointments: [call('13:00', 60)] }, 'Nothing more is asked of today.'],
    ['an empty day past its hard stop', { now: 1080 }, 'Nothing more is asked of today.'],
  ];
  for (const [what, day, sentence] of sentences) {
    it(`says “${sentence}” of ${what}`, () => {
      const now = day.now ?? NOON;
      assert.equal(daySentence(rowsOf({ ...day, now }), now), sentence);
    });
  }
});

describe('a day with no room for the length chosen', () => {
  const lines: [string, { fitsShorter: boolean; stop: string | null }, string][] = [
    ['says that a shorter one would fit', { fitsShorter: true, stop: null }, 'Nothing that long is free today. Something shorter would fit.'],
    ['says that it is full', { fitsShorter: false, stop: null }, 'Nothing more is free today.'],
    ['names the hard stop once it has passed', { fitsShorter: false, stop: '17:30' }, 'Nothing is free today after 17:30.'],
  ];
  for (const [what, why, line] of lines) {
    it(what, () => assert.equal(noRoomLine('today', why), line));
  }
});

describe('how tall time is drawn', () => {
  it('can always be pressed, and is taller for longer', () => {
    assert.equal(rowHeight(5), 44);
    const heights = [15, 30, 60, 120, 240, 480].map(rowHeight);
    assert.deepEqual(heights, [...new Set(heights)].sort((a, b) => a - b));
  });

  it('keeps a whole free day within a small pane', () => {
    assert.ok(rowHeight(10 * 60) <= 170);
  });
});
