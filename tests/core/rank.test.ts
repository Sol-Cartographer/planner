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
  pressure,
  rankTasks,
} from '../../src/core/rank.ts';
import { pressureOfRating } from '../../src/core/urgency.ts';
import { TODAY, makeTask } from '../helpers.ts';

const RATINGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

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

describe('pressure', () => {
  it('is 10 without a due date', () => {
    assert.equal(pressure(makeTask(), TODAY), 10);
  });

  it('is 100 when there is no slack left', () => {
    assert.equal(pressure(dueIn(1), TODAY), 100);
    assert.equal(pressure(dueIn(0), TODAY), 100);
    assert.equal(pressure(dueIn(-5), TODAY), 100);
  });

  it('steps down as slack grows', () => {
    assert.equal(pressure(dueIn(2), TODAY), 80);
    assert.equal(pressure(dueIn(3), TODAY), 60);
    assert.equal(pressure(dueIn(4), TODAY), 60);
    assert.equal(pressure(dueIn(5), TODAY), 40);
    assert.equal(pressure(dueIn(8), TODAY), 40);
    assert.equal(pressure(dueIn(9), TODAY), 20);
    assert.equal(pressure(dueIn(60), TODAY), 20);
  });

  it('takes the days of work off the slack', () => {
    const longTask = makeTask({ minutes: 180, due: addDays(TODAY, 3) });
    assert.equal(daysOfWork(180), 2);
    assert.equal(pressure(longTask, TODAY), 80);
  });

  it('takes a task without a length for one of 25 minutes', () => {
    for (const days of [0, 2, 4, 8, 60]) {
      const due = addDays(TODAY, days);
      assert.equal(pressure(makeTask({ minutes: null, due }), TODAY), pressure(makeTask({ minutes: 25, due }), TODAY));
    }
  });

  it('adds 5 when the task is dreaded, with or without a due date', () => {
    assert.equal(pressure(makeTask({ flaggedDread: true }), TODAY), 15);
    assert.equal(pressure(makeTask({ deferrals: 2, due: addDays(TODAY, 1) }), TODAY), 105);
  });

  describe('when the person rated how urgent it is', () => {
    it('is what the rating is worth without a due date', () => {
      for (const rating of RATINGS) {
        assert.equal(pressure(makeTask({ urgency: rating }), TODAY), pressureOfRating(rating));
      }
    });

    it('is for a 5 what it is for a task nobody rated', () => {
      assert.equal(pressure(makeTask({ urgency: 5 }), TODAY), pressure(makeTask({ urgency: null }), TODAY));
    });

    it('follows the rating while the date is far off, so a task can be held back as well as pulled forward', () => {
      const due = addDays(TODAY, 60);
      for (const rating of RATINGS) {
        assert.equal(pressure(makeTask({ urgency: rating, due }), TODAY), pressureOfRating(rating));
      }
    });

    it('is the higher of the two once the date is close', () => {
      assert.equal(pressure(makeTask({ urgency: 6, due: addDays(TODAY, 5) }), TODAY), 40);
      assert.equal(pressure(makeTask({ urgency: 7, due: addDays(TODAY, 5) }), TODAY), 50);
      assert.equal(pressure(makeTask({ urgency: 9, due: addDays(TODAY, 2) }), TODAY), 90);
      assert.equal(pressure(makeTask({ urgency: 9, due: TODAY }), TODAY), 100);
    });

    it('never lets a low rating hide a date that is close', () => {
      for (const days of [-5, 0, 1, 2, 4, 8]) {
        const due = addDays(TODAY, days);
        for (const rating of RATINGS) {
          assert.ok(pressure(makeTask({ urgency: rating, due }), TODAY) >= pressure(makeTask({ due }), TODAY));
        }
      }
    });

    it('still adds 5 when the task is dreaded', () => {
      assert.equal(pressure(makeTask({ urgency: 1, flaggedDread: true }), TODAY), 7);
      assert.equal(pressure(makeTask({ urgency: 10, flaggedDread: true }), TODAY), 105);
    });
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

  it('puts the most pressing first', () => {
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
    assert.equal(pressure(tasks[0]!, TODAY), pressure(tasks[1]!, TODAY));
    assert.deepEqual(ids(rankTasks(tasks, TODAY)), ['sooner', 'later']);
  });

  it('then by the older task', () => {
    const tasks = [
      makeTask({ id: 'newer', created: '2026-12-10' }),
      makeTask({ id: 'older', created: '2026-11-02' }),
    ];
    assert.deepEqual(ids(rankTasks(tasks, TODAY)), ['older', 'newer']);
  });

  it('takes one that comes back for as old as the day it came back', () => {
    const chore = makeTask({ id: 'chore', created: '2026-01-01', comesBack: 'every week', lastDone: '2026-12-05T10:00:00' });
    const others = [makeTask({ id: 'newer', created: '2026-12-13' }), makeTask({ id: 'older', created: '2026-12-10' })];
    assert.deepEqual(ids(rankTasks([{ ...chore, reviewOn: '2026-12-12' }, ...others], TODAY)), ['older', 'chore', 'newer']);
    assert.deepEqual(ids(rankTasks([{ ...chore, reviewOn: null }, ...others], TODAY)), ['chore', 'older', 'newer']);
    assert.deepEqual(ids(rankTasks([{ ...chore, reviewOn: null, lastDone: null }, ...others], TODAY)), ['chore', 'older', 'newer']);
  });

  it('then by the title', () => {
    const tasks = [
      makeTask({ id: 'b', title: 'Book the dentist' }),
      makeTask({ id: 'a', title: 'Answer Sam' }),
    ];
    assert.deepEqual(ids(rankTasks(tasks, TODAY)), ['a', 'b']);
  });

  it('puts what is rated above 5 before the tasks nobody rated, and what is rated below 5 behind them', () => {
    const tasks = [
      makeTask({ id: 'rated-4', urgency: 4 }),
      makeTask({ id: 'not-rated' }),
      makeTask({ id: 'rated-6', urgency: 6 }),
    ];
    assert.deepEqual(ids(rankTasks(tasks, TODAY)), ['rated-6', 'not-rated', 'rated-4']);
  });

  it('lets a high rating pass a date that is further off, but not one that is here', () => {
    const tasks = [
      makeTask({ id: 'next-month', due: addDays(TODAY, 30) }),
      makeTask({ id: 'today', due: TODAY }),
      makeTask({ id: 'rated-9', urgency: 9 }),
    ];
    assert.deepEqual(ids(rankTasks(tasks, TODAY)), ['today', 'rated-9', 'next-month']);
  });

  it('settles a list where everything is a 9 by due date, then age, then title', () => {
    const tasks = [
      makeTask({ id: 'b', title: 'Book the dentist', urgency: 9 }),
      makeTask({ id: 'a', title: 'Answer Sam', urgency: 9 }),
      makeTask({ id: 'older', urgency: 9, created: '2026-11-02' }),
      makeTask({ id: 'later', urgency: 9, due: addDays(TODAY, 40) }),
      makeTask({ id: 'sooner', urgency: 9, due: addDays(TODAY, 20) }),
    ];
    assert.deepEqual(ids(rankTasks(tasks, TODAY)), ['sooner', 'later', 'older', 'a', 'b']);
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
