import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Task } from '../../src/core/types.ts';
import { changedFields, comesBackRule, fieldsOf, lengthsFor, rhythmsFor, showsOwnStep } from '../../src/ui/editing.ts';
import { TODAY, makeTask } from '../helpers.ts';

describe('the lengths to choose from', () => {
  const usual = [5, 15, 30, 60, 120, 240];
  const cases: [string, number | null, number[]][] = [
    ['are the usual six when nobody has said', null, usual],
    ['are the usual six when the task has one of them', 60, usual],
    ['have a length of the task’s own among them', 25, [5, 15, 25, 30, 60, 120, 240]],
  ];
  for (const [what, minutes, lengths] of cases) {
    it(what, () => assert.deepEqual(lengthsFor(makeTask({ minutes })), lengths));
  }
});

describe('how often a task can come back', () => {
  const usual = [null, 'every day', 'every week', 'every 2 weeks', 'every month'];

  it('is one of the usual five, or what its note says besides', () => {
    assert.deepEqual(rhythmsFor(makeTask({ comesBack: 'every week' })), usual);
    assert.deepEqual(rhythmsFor(makeTask({ comesBack: 'every 3 months' })), [...usual, 'every 3 months']);
  });

  const rules: [string, string, string | null, string][] = [
    ['without a date', '', null, 'Counted from the day you finish it.'],
    ['with a date', '2026-12-22', null, 'Its date moves on each time you finish it.'],
    ['once it was done', '', '2026-12-08T10:00:00', 'Counted from the day you finish it. Last done on 8 Dec.'],
    ['when it was done today', '', TODAY, 'Counted from the day you finish it. Last done today.'],
  ];
  for (const [when, due, lastDone, words] of rules) {
    it(`has its rule beside it, ${when}`, () => assert.equal(comesBackRule(due, lastDone, TODAY), words));
  }
});

describe('the field for the first step', () => {
  const miniTasks = [{ text: 'Fold the shirts', done: false }];
  const cases: [string, Partial<Task>, boolean][] = [
    ['is there for a task without a list', {}, true],
    ['is left out for one with a list, whose card shows the next mini task', { miniTasks }, false],
    ['is there with a list as long as the card is only a look', { miniTasks, flaggedDread: true }, true],
  ];
  for (const [what, task, isShown] of cases) {
    it(what, () => assert.equal(showsOwnStep(makeTask(task)), isShown));
  }
});

describe('what was changed', () => {
  const task = makeTask({ minutes: 25, due: '2026-12-22' });

  it('is nothing when the sheet was only looked at', () => {
    assert.deepEqual(changedFields(task, fieldsOf(task)), {});
  });

  it('is only the fields that say something else, a cleared one included', () => {
    assert.deepEqual(changedFields(task, { ...fieldsOf(task), title: 'Pack the bag', due: '', minutes: null }), {
      title: 'Pack the bag',
      due: '',
      minutes: null,
    });
  });
});
