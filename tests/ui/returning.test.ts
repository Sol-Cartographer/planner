import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { toCard } from '../../src/core/run.ts';
import type { Task } from '../../src/core/types.ts';
import { awayFromRun, byReturnDay } from '../../src/ui/returning.ts';
import { TODAY, makeTask } from '../helpers.ts';

const WORDS = { anyDay: 'Any day', anyDayFirst: false, back: 'Back on' };

const task = (id: string, changes: Partial<Task> = {}) => makeTask({ id, ...changes });

/** The list as it is read: each heading with the ids under it. */
const read = (tasks: Task[], words = WORDS, shown = 8) =>
  byReturnDay(tasks, TODAY, words, shown).map(({ heading, tasks: group }) => [heading, ...group.map(({ id }) => id)]);

describe('the open tasks that are on no card', () => {
  const run = [
    task('kept'),
    task('done for this time', { comesBack: 'every week', reviewOn: '2026-12-22' }),
    task('finished', { done: TODAY }),
    task('on screen', { reviewOn: '2026-12-20' }),
  ];
  const tasks = [...run, task('elsewhere')];
  const away = awayFromRun({ tasks, run: run.map((entry) => toCard(entry, 'main')), position: 3, today: TODAY });

  it('are those outside the run, and those that were done for this time in it', () => {
    assert.deepEqual(away.map(({ id }) => id), ['done for this time', 'elsewhere']);
  });
});

describe('put-away tasks by the day they come back', () => {
  it('has the nearest day first, and the tasks of one day together in the order they came', () => {
    const tasks = [
      task('late', { reviewOn: '2026-12-26' }),
      task('soon', { reviewOn: '2026-12-16' }),
      task('later still', { reviewOn: '2026-12-26' }),
      task('soon too', { reviewOn: '2026-12-16' }),
    ];
    assert.deepEqual(read(tasks), [
      ['Back tomorrow', 'soon', 'soon too'],
      ['Back on 26 Dec', 'late', 'later still'],
    ]);
  });

  it('counts a day that has come, or has gone by, as any day', () => {
    const tasks = [task('never put off'), task('back today', { reviewOn: TODAY }), task('back last week', { reviewOn: '2026-12-08' })];
    assert.deepEqual(read(tasks), [['Any day', 'never put off', 'back today', 'back last week']]);
  });

  it('has what could be any day before the dates or after them, as the design wants it', () => {
    const tasks = [task('dated', { reviewOn: '2026-12-26' }), task('free')];
    assert.deepEqual(read(tasks), [['Back on 26 Dec', 'dated'], ['Any day', 'free']]);
    assert.deepEqual(read(tasks, { anyDay: 'Ready when you are', anyDayFirst: true, back: 'Back' }), [['Ready when you are', 'free'], ['Back 26 Dec', 'dated']]);
  });

  it('has what waits on someone after everything else, whatever day is on it', () => {
    const tasks = [task('waiting', { waitingOn: 'Sam', reviewOn: '2026-12-16' }), task('dated', { reviewOn: '2026-12-26' }), task('free')];
    assert.deepEqual(read(tasks), [['Back on 26 Dec', 'dated'], ['Any day', 'free'], ['Waiting on someone', 'waiting']]);
  });

  it('shows as many as are asked for in all, the nearest first', () => {
    const tasks = [task('one'), task('two'), task('three'), task('dated', { reviewOn: '2026-12-26' })];
    assert.deepEqual(read(tasks, WORDS, 2), [['Back on 26 Dec', 'dated'], ['Any day', 'one']]);
    assert.deepEqual(read(tasks, WORDS, 4), [['Back on 26 Dec', 'dated'], ['Any day', 'one', 'two', 'three']]);
  });
});
