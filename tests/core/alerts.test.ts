import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { HEADS_UP_MINUTES, alertsDue, minuteOfDay } from '../../src/core/alerts.ts';
import type { Appointment } from '../../src/core/types.ts';
import { TODAY } from '../helpers.ts';

const CALL: Appointment = { day: TODAY, time: '09:30', title: 'Team call' };
const NINE_THIRTY = 9 * 60 + 30;
const NONE_SENT: ReadonlySet<string> = new Set();

describe('minuteOfDay', () => {
  it('reads HH:MM and H:MM', () => {
    assert.equal(minuteOfDay('09:30'), NINE_THIRTY);
    assert.equal(minuteOfDay('9:30'), NINE_THIRTY);
    assert.equal(minuteOfDay('00:00'), 0);
  });

  it('refuses anything that is not a time of day', () => {
    for (const text of ['', 'soon', '24:00', '12:60', '12.30']) assert.equal(minuteOfDay(text), null);
  });
});

describe('alertsDue', () => {
  it('gives a heads-up ten minutes before an appointment', () => {
    const alerts = alertsDue([CALL], '17:30', TODAY, NINE_THIRTY - HEADS_UP_MINUTES, NONE_SENT);
    assert.deepEqual(alerts.map((a) => a.title), [`In ${HEADS_UP_MINUTES} minutes`]);
    assert.equal(alerts[0]?.body, 'Team call');
  });

  it('says "Now" at the appointment, and still does a minute later', () => {
    for (const minute of [NINE_THIRTY, NINE_THIRTY + 1]) {
      assert.deepEqual(alertsDue([CALL], '17:30', TODAY, minute, NONE_SENT).map((a) => a.title), ['Now']);
    }
  });

  it('skips a reminder whose moment has passed, instead of sending it late', () => {
    assert.deepEqual(alertsDue([CALL], '17:30', TODAY, NINE_THIRTY + 2, NONE_SENT), []);
  });

  it('sends each reminder once', () => {
    const first = alertsDue([CALL], '17:30', TODAY, NINE_THIRTY, NONE_SENT);
    const sent = new Set(first.map((a) => a.key));
    assert.deepEqual(alertsDue([CALL], '17:30', TODAY, NINE_THIRTY, sent), []);
  });

  it('announces the hard stop', () => {
    const alerts = alertsDue([], '17:30', TODAY, 17 * 60 + 30, NONE_SENT);
    assert.deepEqual(alerts.map((a) => a.title), ['Hard stop']);
  });

  it('ignores appointments on other days, unreadable times and an unreadable hard stop', () => {
    const others: Appointment[] = [
      { ...CALL, day: '2026-12-16' },
      { ...CALL, time: 'morning' },
    ];
    assert.deepEqual(alertsDue(others, 'later', TODAY, NINE_THIRTY, NONE_SENT), []);
  });
});
