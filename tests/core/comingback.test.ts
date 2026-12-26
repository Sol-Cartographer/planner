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
    ['every month on the 31st', 'every month on the 31st'],
    ['Monthly on the 1st', 'every month on the 1st'],
    ['every 2 months on the 15', 'every 2 months on the 15th'],
    ['every year on 29th', 'every year on the 29th'],
    ['every monday', null],
    ['next week', null],
    ['every 0 days', null],
    ['every 1000 years', null],
    ['every month on the 32nd', null],
    ['every month on the 0', null],
    ['every month on friday', null],
    ['every week on the 1st', null],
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
      ['every month on the 1st', '2027-01-01'],
      ['every 2 months on the 31st', '2027-02-28'],
    ];
    for (const [comesBack, reviewOn] of rhythms) {
      it(`is counted from the day it was done, ${comesBack}`, () => {
        assert.deepEqual(nextTime(makeTask({ comesBack }), TODAY), { comesBack, due: null, reviewOn });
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
      ['takes the day its rule says, whatever date it has now', { comesBack: 'every month on the 31st', due: '2026-12-20' }, '2027-01-31', '2027-01-30'],
    ];
    for (const [what, task, due, reviewOn] of cases) {
      it(what, () => {
        const next = nextTime(makeTask(task), TODAY);
        assert.deepEqual([next?.due, next?.reviewOn], [due, reviewOn]);
      });
    }

    it('leaves one that moved on today already, when it is finished once more', () => {
      const task = makeTask({ comesBack: 'every month', due: '2027-01-01', lastDone: `${TODAY}T09:00:00` });
      assert.equal(nextTime(task, TODAY)?.due, '2027-01-01');
      assert.equal(nextTime({ ...task, comesBack: 'every month on the 31st' }, TODAY)?.due, '2027-01-01');
      assert.equal(nextTime({ ...task, due: TODAY }, TODAY)?.due, '2027-01-15');
    });

    it('is the first one of the row, wherever that began', () => {
      const random = seededRandom(20261225);
      for (let count = 0; count < 200; count += 1) {
        const months = 1 + Math.floor(random() * 5);
        const begin = addDays(TODAY, -Math.floor(random() * 9000));
        const onThe = random() < 0.5 ? undefined : 1 + Math.floor(random() * 31);
        const row = Array.from({ length: 400 }, (_, step) => addMonths(begin, months * (step + 1), onThe));
        const task = makeTask({ comesBack: `every ${months} months${onThe ? ` on the ${onThe}` : ''}`, due: begin });
        assert.equal(nextTime(task, TODAY)?.due, row.find((day) => day > TODAY), `${begin}, ${task.comesBack}`);
      }
    });
  });
});

describe('a date at the end of a month', () => {
  /** How often it comes back and its date, after each of so many finishes, all of them on the date itself. */
  function finished(task: Partial<Task>, times: number): string[] {
    let now = makeTask(task);
    return Array.from({ length: times }, () => {
      now = { ...now, ...nextTime(now, now.due!) };
      return `${now.comesBack}: ${now.due}`;
    });
  }

  it('is on its day again after a month that was too short, because the rule says from then on which day is meant', () => {
    assert.deepEqual(finished({ comesBack: 'every month', due: '2026-12-31' }, 4), [
      'every month: 2027-01-31',
      'every month on the 31st: 2027-02-28',
      'every month on the 31st: 2027-03-31',
      'every month on the 31st: 2027-04-30',
    ]);
  });

  it('is on the 29th of February again in the next leap year', () => {
    const dates = finished({ comesBack: 'every year', due: '2028-02-29' }, 4);
    assert.deepEqual([dates[0], dates[3]], ['every year on the 29th: 2029-02-28', 'every year on the 29th: 2032-02-29']);
  });

  it('needs no such rule where the step ends in a month that is long enough', () => {
    const passed = nextTime(makeTask({ comesBack: 'every month', due: '2026-08-31' }), TODAY);
    assert.deepEqual([passed?.comesBack, passed?.due], ['every month', '2026-12-31']);
  });
});

describe('dateBefore', () => {
  it('is a step back, from where the next finish leads to the same date', () => {
    const task = makeTask({ comesBack: 'every month', due: '2027-01-10' });
    const before = dateBefore(task);
    assert.equal(before, '2026-12-10');
    assert.equal(nextTime({ ...task, due: before }, TODAY)?.due, '2027-01-10');
  });

  it('is the day its rule says, where the date is in a month that was too short for it', () => {
    assert.equal(dateBefore(makeTask({ comesBack: 'every month on the 31st', due: '2027-02-28' })), '2027-01-31');
  });

  it('is the date itself for a task that is done once, and none where there is none', () => {
    assert.equal(dateBefore(makeTask({ due: '2027-01-10' })), '2027-01-10');
    assert.equal(dateBefore(makeTask({ comesBack: 'every day' })), null);
  });
});
