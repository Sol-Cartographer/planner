import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dateBefore, howOften, nextTime } from '../../src/core/comingback.ts';
import { addDays, addMonths } from '../../src/core/dates.ts';
import type { Day, Task } from '../../src/core/types.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { seededRandom } from '../random.ts';

describe('howOften', () => {
  const typed: [string, string | null][] = [
    ['every day', 'every day'],
    ['every 2 weeks', 'every 2 weeks'],
    ['Every 3 days', 'every 3 days'],
    ['  every   month ', 'every month'],
    ['every 1 year', 'every year'],
    ['2 weeks', 'every 2 weeks'],
    ['week', 'every week'],
    ['everyday', 'every day'],
    ['Weekly', 'every week'],
    ['every other week', 'every 2 weeks'],
    ['every six months', 'every 6 months'],
    ['every monday', null],
    ['next week', null],
    ['every 0 days', null],
    ['every 1000 years', null],
    ['yes', null],
    ['', null],
  ];
  for (const [text, words] of typed) {
    it(`reads “${text}” as ${words ?? 'never'}`, () => assert.equal(howOften(text), words));
  }
});

describe('nextTime', () => {
  it('is never for a task that is done once', () => {
    assert.equal(nextTime(makeTask({ due: TODAY }), TODAY), null);
  });

  describe('without a date', () => {
    const rhythms: [string, Day][] = [
      ['every day', '2026-12-16'],
      ['every week', '2026-12-22'],
      ['every 2 weeks', '2026-12-29'],
      ['every month', '2027-01-15'],
      ['every year', '2027-12-15'],
    ];
    for (const [comesBack, reviewOn] of rhythms) {
      it(`is counted from the day it was done, ${comesBack}`, () => {
        assert.deepEqual(nextTime(makeTask({ comesBack }), TODAY), { due: null, reviewOn });
      });
    }
  });

  describe('with a date', () => {
    const cases: [string, Partial<Task>, Day, Day][] = [
      ['moves it on, and is back a day before for a short task', { comesBack: 'every week', due: TODAY }, '2026-12-22', '2026-12-21'],
      ['passes the old date also when that is still to come', { comesBack: 'every week', due: '2026-12-18' }, '2026-12-25', '2026-12-24'],
      ['passes today in one go, however long it was left', { comesBack: 'every week', due: '2026-10-06' }, '2026-12-22', '2026-12-21'],
      ['is back as many days before as the work takes', { comesBack: 'every week', due: TODAY, minutes: 240 }, '2026-12-22', '2026-12-19'],
      ['is back tomorrow at the earliest', { comesBack: 'every day', due: TODAY }, '2026-12-16', '2026-12-16'],
      ['keeps the day of the month', { comesBack: 'every month', due: '2026-10-31' }, '2026-12-31', '2026-12-30'],
      ['takes the last day of a month that is too short', { comesBack: 'every month', due: '2027-01-31' }, '2027-02-28', '2027-02-27'],
      ['does the same for a day that only a leap year has', { comesBack: 'every year', due: '2024-02-29' }, '2027-02-28', '2027-02-27'],
    ];
    for (const [what, task, due, reviewOn] of cases) {
      it(what, () => assert.deepEqual(nextTime(makeTask(task), TODAY), { due, reviewOn }));
    }

    it('leaves one that moved on today already, when it is finished once more', () => {
      const task = makeTask({ comesBack: 'every month', due: '2027-01-01', lastDone: `${TODAY}T09:00:00` });
      assert.equal(nextTime(task, TODAY)?.due, '2027-01-01');
      assert.equal(nextTime({ ...task, due: TODAY }, TODAY)?.due, '2027-01-15');
    });

    it('is the first one of the row, wherever that began', () => {
      const random = seededRandom(20261225);
      for (let count = 0; count < 200; count += 1) {
        const months = 1 + Math.floor(random() * 5);
        const begin = addDays(TODAY, -Math.floor(random() * 9000));
        const row = Array.from({ length: 400 }, (_, step) => addMonths(begin, months * (step + 1)));
        const task = makeTask({ comesBack: `every ${months} months`, due: begin });
        assert.equal(nextTime(task, TODAY)?.due, row.find((day) => day > TODAY), `${begin}, ${task.comesBack}`);
      }
    });
  });
});

describe('dateBefore', () => {
  it('is a step back, from where the next finish leads to the same date', () => {
    const task = makeTask({ comesBack: 'every month', due: '2027-01-10' });
    const before = dateBefore(task);
    assert.equal(before, '2026-12-10');
    assert.equal(nextTime({ ...task, due: before }, TODAY)?.due, '2027-01-10');
  });

  it('is the date itself for a task that is done once, and none where there is none', () => {
    assert.equal(dateBefore(makeTask({ due: '2027-01-10' })), '2027-01-10');
    assert.equal(dateBefore(makeTask({ comesBack: 'every day' })), null);
  });
});
