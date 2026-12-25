import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays, addMonths, clockTimeOf, dayOf, daysBetween, minuteAt, parseDay, shortDate, toDay, toMoment, whenWords } from '../../src/core/dates.ts';
import type { Day } from '../../src/core/types.ts';

// A zone with daylight saving, so the tests below cross real clock changes
// (2026: forward on 8 March, back on 1 November) wherever they are run.
process.env.TZ = 'America/Toronto';

describe('toDay', () => {
  it('gives the local calendar day', () => {
    assert.equal(toDay(new Date(2026, 11, 22, 9, 30)), '2026-12-22');
  });

  it('stays on the local day late in the evening, when UTC is already tomorrow', () => {
    assert.equal(toDay(new Date(2026, 11, 22, 23, 59)), '2026-12-22');
  });

  it('pads the month and the date', () => {
    assert.equal(toDay(new Date(2026, 0, 5, 0, 0)), '2026-01-05');
  });
});

describe('parseDay', () => {
  it('accepts a day in the standard form', () => {
    assert.equal(parseDay('2026-12-22'), '2026-12-22');
  });

  it('accepts a month and date written without leading zeros', () => {
    assert.equal(parseDay('2026-1-5'), '2026-01-05');
  });

  it('ignores space around the day', () => {
    assert.equal(parseDay('  2026-12-22 '), '2026-12-22');
  });

  it('refuses a date that does not exist', () => {
    assert.equal(parseDay('2026-02-30'), null);
    assert.equal(parseDay('2026-13-01'), null);
    assert.equal(parseDay('2026-00-10'), null);
  });

  it('accepts 29 February only in a leap year', () => {
    assert.equal(parseDay('2028-02-29'), '2028-02-29');
    assert.equal(parseDay('2026-02-29'), null);
  });

  it('refuses anything that is not a day', () => {
    assert.equal(parseDay(''), null);
    assert.equal(parseDay('tomorrow'), null);
    assert.equal(parseDay('22-12-2026'), null);
    assert.equal(parseDay('2026-12-22T10:00:00'), null);
  });
});

describe('addDays', () => {
  it('returns the same day for zero', () => {
    assert.equal(addDays('2026-12-15', 0), '2026-12-15');
  });

  it('moves forward across the end of a month and a year', () => {
    assert.equal(addDays('2026-11-30', 1), '2026-12-01');
    assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  });

  it('moves back for a negative count', () => {
    assert.equal(addDays('2026-03-01', -1), '2026-02-28');
    assert.equal(addDays('2027-01-02', -3), '2026-12-30');
  });

  it('knows leap years', () => {
    assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  });

  it('does not skip or repeat a day when the clocks change', () => {
    assert.equal(addDays('2026-03-07', 1), '2026-03-08');
    assert.equal(addDays('2026-03-08', 1), '2026-03-09');
    assert.equal(addDays('2026-10-31', 1), '2026-11-01');
    assert.equal(addDays('2026-11-01', 1), '2026-11-02');
    assert.equal(addDays('2026-11-02', -1), '2026-11-01');
  });
});

describe('addMonths', () => {
  const cases: [Day, number, Day][] = [
    ['2026-12-15', 1, '2027-01-15'],
    ['2026-03-15', -1, '2026-02-15'],
    ['2026-01-31', 1, '2026-02-28'],
    ['2026-01-31', 2, '2026-03-31'],
    ['2028-02-29', 12, '2029-02-28'],
  ];
  for (const [day, count, result] of cases) {
    it(`gives ${result} for ${day} and ${count}`, () => assert.equal(addMonths(day, count), result));
  }
});

describe('daysBetween', () => {
  it('is zero for the same day', () => {
    assert.equal(daysBetween('2026-12-15', '2026-12-15'), 0);
  });

  it('is positive when the second day is later', () => {
    assert.equal(daysBetween('2026-12-15', '2026-12-22'), 7);
  });

  it('is negative when the second day is earlier', () => {
    assert.equal(daysBetween('2026-12-22', '2026-12-15'), -7);
  });

  it('counts across a year', () => {
    assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
    assert.equal(daysBetween('2026-01-01', '2027-01-01'), 365);
  });

  it('counts whole days across both clock changes', () => {
    assert.equal(daysBetween('2026-03-07', '2026-03-09'), 2);
    assert.equal(daysBetween('2026-10-31', '2026-11-02'), 2);
  });

  it('undoes addDays', () => {
    assert.equal(daysBetween('2026-03-01', addDays('2026-03-01', 40)), 40);
  });
});

describe('shortDate', () => {
  it('writes the date and a short month name', () => {
    assert.equal(shortDate('2026-12-22'), '22 Dec');
  });

  it('drops the leading zero of the date', () => {
    assert.equal(shortDate('2026-01-05'), '5 Jan');
    assert.equal(shortDate('2026-09-09'), '9 Sep');
  });

  it('shows a day it cannot read as it was written', () => {
    assert.equal(shortDate('soon'), 'soon');
  });
});

describe('a moment', () => {
  it('is the local day and time, as Obsidian writes them', () => {
    assert.equal(toMoment(new Date(2026, 11, 5, 23, 9, 7)), '2026-12-05T23:09:07');
  });

  it('has a day, and a time unless it is only a day', () => {
    assert.deepEqual([dayOf('2026-12-05T23:09:07'), clockTimeOf('2026-12-05T23:09:07')], ['2026-12-05', '23:09']);
    assert.deepEqual([dayOf('2026-12-05'), clockTimeOf('2026-12-05')], ['2026-12-05', '']);
  });
});

describe('minuteAt', () => {
  it('counts from midnight by the clock on the wall', () => {
    assert.equal(minuteAt(new Date(2026, 11, 22, 0, 0)), 0);
    assert.equal(minuteAt(new Date(2026, 11, 22, 14, 5, 59)), 14 * 60 + 5);
  });

  it('goes by the clock also on a day that lost an hour', () => {
    assert.equal(minuteAt(new Date(2026, 2, 8, 9, 0)), 9 * 60);
  });
});

describe('whenWords', () => {
  const cases: [string, string][] = [
    ['2026-12-22', 'today'],
    ['2026-12-23', 'tomorrow'],
    ['2026-12-26', 'on Saturday 26 Dec'],
    ['2027-01-01', 'on Friday 1 Jan'],
  ];
  for (const [day, words] of cases) {
    it(`says ${words}`, () => assert.equal(whenWords(day, '2026-12-22'), words));
  }
});
