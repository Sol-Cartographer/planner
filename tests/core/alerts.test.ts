import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { HEADS_UP_MINUTES, alertsDue, blockAlerts, blocksStarting, minuteOfDay } from '../../src/core/alerts.ts';
import { LIST_DONE_STEP } from '../../src/core/minitasks.ts';
import { toCard } from '../../src/core/run.ts';
import type { Appointment, Block } from '../../src/core/types.ts';
import { TODAY, makeTask } from '../helpers.ts';

const CALL: Appointment = { day: TODAY, time: '09:30', title: 'Team call', minutes: null };
const TAX: Block = { day: TODAY, time: '09:30', minutes: 45, taskId: 'Tax upload' };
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

  it('says the same of an appointment whether or not it has a length', () => {
    for (const minute of [NINE_THIRTY - HEADS_UP_MINUTES, NINE_THIRTY]) {
      const due = (appointment: Appointment) => alertsDue([appointment], '17:30', TODAY, minute, NONE_SENT);
      assert.deepEqual(due({ ...CALL, minutes: 45 }), due(CALL));
    }
  });
});

describe('blocksStarting', () => {
  it('finds a block in the minute it starts and the one after, and at no other time', () => {
    assert.deepEqual(blocksStarting([TAX], TODAY, NINE_THIRTY - 1), []);
    assert.deepEqual(blocksStarting([TAX], TODAY, NINE_THIRTY), [TAX]);
    assert.deepEqual(blocksStarting([TAX], TODAY, NINE_THIRTY + 1), [TAX]);
    assert.deepEqual(blocksStarting([TAX], TODAY, NINE_THIRTY + 2), []);
  });

  it('finds every block that starts then, and none of another day or with an unreadable time', () => {
    const other: Block = { ...TAX, taskId: 'Send the invoice' };
    const blocks = [{ ...TAX, day: '2026-12-16' }, TAX, { ...TAX, time: 'morning' }, other];
    assert.deepEqual(blocksStarting(blocks, TODAY, NINE_THIRTY), [TAX, other]);
  });
});

describe('blockAlerts', () => {
  const task = makeTask({ id: 'Tax upload', title: 'Tax return', step: 'Find last year’s return.' });

  it('says what was planned, and the first step', () => {
    const [alert, ...more] = blockAlerts([TAX], [makeTask(), task], NONE_SENT);
    assert.deepEqual(more, []);
    assert.equal(alert?.title, 'Planned for now: Tax return');
    assert.equal(alert?.body, 'First: Find last year’s return.');
  });

  it('asks for the step the card would show', () => {
    const dreaded = { ...task, flaggedDread: true };
    const partDone = { ...task, miniTasks: [{ text: 'Find the letter', done: true }, { text: 'Open the site', done: false }] };
    for (const shown of [dreaded, partDone]) {
      assert.equal(blockAlerts([TAX], [shown], NONE_SENT)[0]?.body, `First: ${toCard(shown, 'main').step}`);
    }
  });

  it('says so without calling it a first step when the whole list is ticked', () => {
    const allDone = { ...task, miniTasks: [{ text: 'Find the letter', done: true }] };
    assert.equal(blockAlerts([TAX], [allDone], NONE_SENT)[0]?.body, LIST_DONE_STEP);
  });

  it('is sent once for a block, and again for the same task at another time', () => {
    const sent = new Set(blockAlerts([TAX], [task], NONE_SENT).map((alert) => alert.key));
    assert.deepEqual(blockAlerts([TAX], [task], sent), []);
    assert.equal(blockAlerts([{ ...TAX, time: '14:00' }], [task], sent).length, 1);
    assert.equal(blockAlerts([{ ...TAX, day: '2026-12-16' }], [task], sent).length, 1);
  });

  it('says nothing of a finished task or one that is gone', () => {
    assert.deepEqual(blockAlerts([TAX], [{ ...task, done: TODAY }], NONE_SENT), []);
    assert.deepEqual(blockAlerts([TAX], [makeTask()], NONE_SENT), []);
  });

  it('says nothing of a task put off past that day, or waiting on someone', () => {
    assert.deepEqual(blockAlerts([TAX], [{ ...task, reviewOn: '2026-12-16' }], NONE_SENT), []);
    assert.deepEqual(blockAlerts([TAX], [{ ...task, waitingOn: 'Sam' }], NONE_SENT), []);
    assert.equal(blockAlerts([{ ...TAX, day: '2026-12-16' }], [{ ...task, reviewOn: '2026-12-16' }], NONE_SENT).length, 1);
  });

  it('never takes a block for an appointment of the same name and time', () => {
    const appointment: Appointment = { day: TAX.day, time: TAX.time, title: TAX.taskId, minutes: null };
    const sent = new Set(alertsDue([appointment], '17:30', TODAY, NINE_THIRTY, NONE_SENT).map((alert) => alert.key));
    assert.equal(blockAlerts([TAX], [task], sent).length, 1);
  });
});
