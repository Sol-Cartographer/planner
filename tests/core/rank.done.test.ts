import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays } from '../../src/core/dates.ts';
import { isDoneOn, isFinishedSince } from '../../src/core/rank.ts';
import type { Task } from '../../src/core/types.ts';
import { TODAY, makeTask } from '../helpers.ts';

const YESTERDAY = addDays(TODAY, -1);

describe('isFinishedSince', () => {
  const cases: [string, Partial<Task>, boolean][] = [
    ['never finished', {}, false],
    ['finished for good that day, without a time', { done: TODAY }, true],
    ['finished for good the day before', { done: YESTERDAY, lastDone: `${YESTERDAY}T23:00:00` }, false],
    ['finished for good past midnight, for the day before', { done: YESTERDAY, lastDone: `${TODAY}T00:30:00` }, false],
    ['done for this time before that moment', { lastDone: `${TODAY}T09:59:59` }, false],
    ['done for this time at that moment', { lastDone: `${TODAY}T10:00:00` }, true],
  ];
  for (const [what, task, isSince] of cases) {
    it(`is ${isSince} at ten for a task ${what}`, () => assert.equal(isFinishedSince(makeTask(task), `${TODAY}T10:00`), isSince));
  }

  it('takes a day for its beginning', () => {
    assert.equal(isFinishedSince(makeTask({ lastDone: `${TODAY}T00:00:00` }), TODAY), true);
    assert.equal(isFinishedSince(makeTask({ lastDone: `${YESTERDAY}T23:59:59` }), TODAY), false);
  });
});

describe('isDoneOn', () => {
  const doneToday = { comesBack: 'every week', lastDone: `${TODAY}T08:14:00` };
  const cases: [string, Partial<Task>, boolean][] = [
    ['finished for good, whenever that was', { done: YESTERDAY }, true],
    ['done for this time and away', { ...doneToday, reviewOn: addDays(TODAY, 7) }, true],
    ['done for this time and brought back since', { ...doneToday, reviewOn: null }, false],
    ['put off', { reviewOn: addDays(TODAY, 1) }, false],
    ['still to do', {}, false],
  ];
  for (const [what, task, isDone] of cases) {
    it(`is ${isDone} for a task that is ${what}`, () => assert.equal(isDoneOn(makeTask(task), TODAY), isDone));
  }
});
