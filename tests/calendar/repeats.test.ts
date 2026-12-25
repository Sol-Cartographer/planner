import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import ICAL from 'ical.js';

import { repeatsBetween } from '../../src/calendar/repeats.ts';
import type { Day } from '../../src/core/types.ts';

/** The days a rule gives, for an event at 09:00 that first was on `start`. */
function daysOf(rule: string, start: Day, first: Day, last: Day): Day[] {
  const times = repeatsBetween(ICAL.Recur.fromString(rule), ICAL.Time.fromString(`${start}T09:00:00`, null), first, last);
  assert.ok(times.every((time) => time.hour === 9 && time.minute === 0));
  return times.map((time) => time.toString().slice(0, 10));
}

describe('repeatsBetween', () => {
  // Rules as the screens of Google, Apple and Outlook write them, each started years before.
  const rules: Array<[string, string, Day, Day[]]> = [
    ['every day', 'FREQ=DAILY', '2009-01-05', ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']],
    ['every third day', 'FREQ=DAILY;INTERVAL=3', '2009-01-05', ['2026-12-29', '2027-01-01']],
    ['every weekday', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', '2015-06-01', ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']],
    // 9 January 2020 is 364 weeks before 31 December 2026, and 2 January 365.
    ['every other Thursday', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TH;WKST=SU', '2020-01-09', ['2026-12-31']],
    ['the other Thursdays', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TH;WKST=SU', '2020-01-02', []],
    ['the last weekday of the month', 'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1', '2018-01-31', ['2026-12-31']],
    ['the first Saturday of the month', 'FREQ=MONTHLY;BYDAY=1SA', '2018-01-06', ['2027-01-02']],
    ['the first Friday of the month, Outlook’s way', 'FREQ=MONTHLY;BYDAY=FR;BYSETPOS=1', '2018-01-05', ['2027-01-01']],
    ['the 31st of the month', 'FREQ=MONTHLY;BYMONTHDAY=31', '2018-01-31', ['2026-12-31']],
    ['the last day of the month', 'FREQ=MONTHLY;BYMONTHDAY=-1', '2018-01-31', ['2026-12-31']],
    ['every third month', 'FREQ=MONTHLY;INTERVAL=3', '2018-04-02', ['2027-01-02']],
    ['every month from a 31st', 'FREQ=MONTHLY', '2018-01-31', ['2026-12-31']],
    ['every year', 'FREQ=YEARLY', '1961-12-29', ['2026-12-29']],
    ['every other year', 'FREQ=YEARLY;INTERVAL=2', '1961-12-29', []],
    ['the last Monday of December', 'FREQ=YEARLY;BYMONTH=12;BYDAY=-1MO', '2005-12-26', ['2026-12-28']],
  ];

  for (const [name, rule, start, days] of rules) {
    it(`gives ${name}`, () => {
      assert.deepEqual(daysOf(rule, start, '2026-12-28', '2027-01-03'), days);
    });
  }

  it('gives nothing before the start or after the last of a counted rule', () => {
    assert.deepEqual(daysOf('FREQ=DAILY;COUNT=3', '2026-12-30', '2026-12-28', '2027-01-03'), ['2026-12-30', '2026-12-31', '2027-01-01']);
    assert.deepEqual(daysOf('FREQ=DAILY;COUNT=3', '2009-01-05', '2026-12-28', '2027-01-03'), []);
  });

  it('gives several times a day in step with the start', () => {
    const times = repeatsBetween(
      ICAL.Recur.fromString('FREQ=HOURLY;INTERVAL=8'),
      ICAL.Time.fromString('2015-03-01T06:30:00', null),
      '2026-12-24',
      '2026-12-24',
    );
    assert.deepEqual(times.map(String), ['2026-12-24T06:30:00', '2026-12-24T14:30:00', '2026-12-24T22:30:00']);
  });

  it('leaves out the years that do not have the date', () => {
    assert.deepEqual(daysOf('FREQ=YEARLY', '2024-02-29', '2025-01-01', '2028-12-31'), ['2028-02-29']);
    assert.deepEqual(daysOf('FREQ=YEARLY', '1996-02-29', '2027-01-01', '2028-12-31'), ['2028-02-29']);
  });

  it('sets off near the days asked about, however long ago the event began', () => {
    const steps = mock.method(ICAL.RecurIterator.prototype, 'check_contracting_rules');
    try {
      for (const [, rule, start] of rules) daysOf(rule, start, '2026-12-28', '2027-01-03');
      // Followed from the start these would be over ten thousand; about five hundred are the ones on a 29th, 30th or 31st.
      assert.ok(steps.mock.callCount() < 1000, `${steps.mock.callCount()} steps`);
    } finally {
      steps.mock.restore();
    }
  });

  it('gives up on a rule that never matches, and on one that never ends', () => {
    const hopeless = [
      'FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30',
      'FREQ=DAILY;INTERVAL=7;BYDAY=TU',
      'FREQ=MONTHLY;INTERVAL=24;BYDAY=5MO',
      'FREQ=YEARLY;BYDAY=MO,TU,WE,TH,FR,SA,SU;BYMONTH=2;BYMONTHDAY=0',
      'FREQ=DAILY;INTERVAL=9999;BYMONTH=2;BYMONTHDAY=30',
      'FREQ=DAILY;INTERVAL=2000000000',
      'FREQ=WEEKLY;INTERVAL=2000000000;BYDAY=MO',
      'FREQ=HOURLY;INTERVAL=99999999999',
      'FREQ=DAILY;COUNT=2000000000;BYMONTH=2;BYMONTHDAY=30',
    ];
    for (const rule of hopeless) assert.deepEqual(daysOf(rule, '2025-02-03', '2026-12-28', '2027-01-03'), [], rule);

    const everySecond = ICAL.Recur.fromString('FREQ=SECONDLY');
    const times = repeatsBetween(everySecond, ICAL.Time.fromString('2026-12-28T09:00:00', null), '2026-12-28', '2027-01-03');
    assert.ok(times.length < 5000, `${times.length} times, out of the 600,000 seconds of a week`);
  });

  it('leaves alone the rules the library reads wrongly', () => {
    assert.deepEqual(daysOf('FREQ=YEARLY;BYWEEKNO=20;BYDAY=MO', '2025-05-12', '2026-12-01', '2026-12-31'), []);
    assert.deepEqual(daysOf('FREQ=YEARLY;BYDAY=20MO', '2025-05-19', '2026-12-01', '2026-12-31'), []);
  });
});
