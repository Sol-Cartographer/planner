import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dailyWords } from '../../src/core/dailyword.ts';
import { addDays } from '../../src/core/dates.ts';
import type { Task } from '../../src/core/types.ts';
import { TODAY, makeTask } from '../helpers.ts';

const [TOMORROW, IN_TWO_DAYS, IN_THREE_DAYS] = [1, 2, 3].map((later) => addDays(TODAY, later));

const LANDLORD = makeTask({ id: 'landlord', title: 'Reply to the landlord', step: 'Write two lines: yes, and from when.', due: TODAY });
const PLANTS = makeTask({ id: 'plants', title: 'Water the plants', step: 'Fill the can.', minutes: 5 });

const words = (...tasks: Task[]) => dailyWords('10:00', tasks, TODAY);

describe('the word a day', () => {
  it('comes tomorrow and on the two days after it, and not today', () => {
    assert.deepEqual(words(LANDLORD).map(({ day, at }) => [day, at]), [[TOMORROW, 600], [IN_TWO_DAYS, 600], [IN_THREE_DAYS, 600]]);
  });

  it('offers a task and its step on the first two days, and says on the third that it is the last', () => {
    const offered = ['One small step', 'Reply to the landlord: Write two lines: yes, and from when.', 'landlord'];
    assert.deepEqual(words(LANDLORD).map(({ title, body, taskId }) => [title, body, taskId]), [
      offered,
      offered,
      ['Everything is where you left it', 'Focus keeps quiet until you look in.', null],
    ]);
  });

  it('offers the card that Focus would open with that day, which is a quick one before the most urgent', () => {
    assert.equal(words(LANDLORD, PLANTS)[0]?.taskId, 'plants');
  });

  it('offers a task that is put away from the day on which it is back', () => {
    const later = { ...PLANTS, reviewOn: IN_TWO_DAYS ?? null };
    assert.deepEqual(words(LANDLORD, later).map(({ taskId }) => taskId), ['landlord', 'plants', null]);
  });

  it('asks only for a look at a task that is dreaded and was never started', () => {
    assert.equal(words({ ...LANDLORD, flaggedDread: true })[0]?.body, 'Reply to the landlord: Only look. Write two lines: yes, and from when.');
  });

  for (const [why, changes] of [
    ['it is finished', { done: TODAY }],
    ['it waits on someone', { waitingOn: 'Sam' }],
    ['it is put away for longer', { reviewOn: addDays(TODAY, 4) }],
  ] as const) {
    it(`is left out when nothing could be started: the only task there is, and ${why}`, () => {
      assert.deepEqual(words({ ...LANDLORD, ...changes }), []);
    });
  }

  it('is left out without a time', () => {
    assert.deepEqual(dailyWords('', [LANDLORD], TODAY), []);
  });
});
