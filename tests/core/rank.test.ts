import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays } from '../../src/core/dates.ts';
import {
  DREAD_AFTER_DEFERRALS,
  FOCUSED_MINUTES_PER_DAY,
  daysOfWork,
  isAvailable,
  isDreaded,
  isOpen,
  isUntouchedDread,
  rankTasks,
  urgency,
} from '../../src/core/rank.ts';
import { TODAY, makeTask } from '../helpers.ts';

/** A one-day task due the given number of days from today. */
function dueIn(days: number) {
  return makeTask({ due: addDays(TODAY, days) });
}

function ids(tasks: { id: string }[]): string[] {
  return tasks.map((task) => task.id);
}

describe('isOpen', () => {
  it('is true until the task is finished', () => {
    assert.equal(isOpen(makeTask()), true);
    assert.equal(isOpen(makeTask({ done: TODAY })), false);
  });
});

describe('isAvailable', () => {
  it('is true for a plain open task', () => {
    assert.equal(isAvailable(makeTask(), TODAY), true);
  });

  it('is false for a finished task', () => {
    assert.equal(isAvailable(makeTask({ done: TODAY }), TODAY), false);
  });

  it('is false while waiting on someone', () => {
    assert.equal(isAvailable(makeTask({ waitingOn: 'Sam' }), TODAY), false);
  });

  it('is false while put away until a later day', () => {
    assert.equal(isAvailable(makeTask({ reviewOn: addDays(TODAY, 1) }), TODAY), false);
  });

  it('is true again on the review day and after it', () => {
    assert.equal(isAvailable(makeTask({ reviewOn: TODAY }), TODAY), true);
    assert.equal(isAvailable(makeTask({ reviewOn: addDays(TODAY, -4) }), TODAY), true);
  });
});

describe('isDreaded', () => {
  it('is false for a task that was never skipped or flagged', () => {
    assert.equal(isDreaded(makeTask()), false);
  });

  it('is true when the user flagged it', () => {
    assert.equal(isDreaded(makeTask({ flaggedDread: true })), true);
  });

  it('is true from the second skip on', () => {
    assert.equal(isDreaded(makeTask({ deferrals: DREAD_AFTER_DEFERRALS - 1 })), false);
    assert.equal(isDreaded(makeTask({ deferrals: DREAD_AFTER_DEFERRALS })), true);
    assert.equal(isDreaded(makeTask({ deferrals: DREAD_AFTER_DEFERRALS + 3 })), true);
  });
});

describe('isUntouchedDread', () => {
  it('is true only for a dreaded task that was never started', () => {
    assert.equal(isUntouchedDread(makeTask({ flaggedDread: true })), true);
    assert.equal(isUntouchedDread(makeTask({ flaggedDread: true, starts: 1 })), false);
    assert.equal(isUntouchedDread(makeTask()), false);
  });
});

describe('daysOfWork', () => {
  it('is one day for anything up to a day of focus', () => {
    assert.equal(daysOfWork(5), 1);
    assert.equal(daysOfWork(FOCUSED_MINUTES_PER_DAY), 1);
  });

  it('rounds up to whole days', () => {
    assert.equal(daysOfWork(FOCUSED_MINUTES_PER_DAY + 1), 2);
    assert.equal(daysOfWork(480), 6);
  });

  it('is never less than one', () => {
    assert.equal(daysOfWork(0), 1);
  });
});

describe('urgency', () => {
  it('is 10 without a due date', () => {
    assert.equal(urgency(makeTask(), TODAY), 10);
  });

  it('is 100 when there is no slack left', () => {
    assert.equal(urgency(dueIn(1), TODAY), 100);
    assert.equal(urgency(dueIn(0), TODAY), 100);
    assert.equal(urgency(dueIn(-5), TODAY), 100);
  });

  it('steps down as slack grows', () => {
    assert.equal(urgency(dueIn(2), TODAY), 80);
    assert.equal(urgency(dueIn(3), TODAY), 60);
    assert.equal(urgency(dueIn(4), TODAY), 60);
    assert.equal(urgency(dueIn(5), TODAY), 40);
    assert.equal(urgency(dueIn(8), TODAY), 40);
    assert.equal(urgency(dueIn(9), TODAY), 20);
    assert.equal(urgency(dueIn(60), TODAY), 20);
  });

  it('takes the days of work off the slack', () => {
    const longTask = makeTask({ minutes: 180, due: addDays(TODAY, 3) });
    assert.equal(daysOfWork(longTask.minutes), 2);
    assert.equal(urgency(longTask, TODAY), 80);
  });

  it('adds 5 when the task is dreaded, with or without a due date', () => {
    assert.equal(urgency(makeTask({ flaggedDread: true }), TODAY), 15);
    assert.equal(urgency(makeTask({ deferrals: 2, due: addDays(TODAY, 1) }), TODAY), 105);
  });
});

describe('rankTasks', () => {
  it('returns an empty list for no tasks', () => {
    assert.deepEqual(rankTasks([], TODAY), []);
  });

  it('leaves out tasks that cannot be started today', () => {
    const tasks = [
      makeTask({ id: 'open' }),
      makeTask({ id: 'done', done: TODAY }),
      makeTask({ id: 'waiting', waitingOn: 'Sam' }),
      makeTask({ id: 'put-away', reviewOn: addDays(TODAY, 2) }),
    ];
    assert.deepEqual(ids(rankTasks(tasks, TODAY)), ['open']);
  });

  it('puts the most urgent first', () => {
    const tasks = [
      makeTask({ id: 'no-due' }),
      makeTask({ id: 'next-week', due: addDays(TODAY, 6) }),
      makeTask({ id: 'tomorrow', due: addDays(TODAY, 1) }),
    ];
    assert.deepEqual(ids(rankTasks(tasks, TODAY)), ['tomorrow', 'next-week', 'no-due']);
  });

  it('lifts a dreaded task above an equal one that is not dreaded', () => {
    const tasks = [makeTask({ id: 'easy' }), makeTask({ id: 'dreaded', flaggedDread: true })];
    assert.deepEqual(ids(rankTasks(tasks, TODAY)), ['dreaded', 'easy']);
  });

  it('breaks a tie by the earlier due date', () => {
    const tasks = [
      makeTask({ id: 'later', due: addDays(TODAY, 4) }),
      makeTask({ id: 'sooner', due: addDays(TODAY, 3) }),
    ];
    assert.equal(urgency(tasks[0]!, TODAY), urgency(tasks[1]!, TODAY));
    assert.deepEqual(ids(rankTasks(tasks, TODAY)), ['sooner', 'later']);
  });

  it('then by the older task', () => {
    const tasks = [
      makeTask({ id: 'newer', created: '2026-12-10' }),
      makeTask({ id: 'older', created: '2026-11-02' }),
    ];
    assert.deepEqual(ids(rankTasks(tasks, TODAY)), ['older', 'newer']);
  });

  it('then by the title', () => {
    const tasks = [
      makeTask({ id: 'b', title: 'Book the dentist' }),
      makeTask({ id: 'a', title: 'Answer Sam' }),
    ];
    assert.deepEqual(ids(rankTasks(tasks, TODAY)), ['a', 'b']);
  });

  it('does not reorder the list it was given', () => {
    const tasks = Object.freeze([
      makeTask({ id: 'no-due' }),
      makeTask({ id: 'tomorrow', due: addDays(TODAY, 1) }),
    ]);
    rankTasks(tasks, TODAY);
    assert.deepEqual(ids([...tasks]), ['no-due', 'tomorrow']);
  });
});
