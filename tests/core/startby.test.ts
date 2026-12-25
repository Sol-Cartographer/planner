import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays } from '../../src/core/dates.ts';
import { SPARE_DAYS, startBy, upcoming } from '../../src/core/startby.ts';
import { TODAY, makeTask } from '../helpers.ts';

describe('startBy', () => {
  it('is null without a due date', () => {
    assert.equal(startBy(makeTask()), null);
  });

  it('is the due date minus one day of work and the spare days for a short task', () => {
    assert.equal(SPARE_DAYS, 2);
    assert.equal(startBy(makeTask({ minutes: 25, due: '2026-12-22' })), '2026-12-19');
  });

  it('moves earlier for a task that takes several days', () => {
    assert.equal(startBy(makeTask({ minutes: 200, due: '2026-12-22' })), '2026-12-17');
  });

  it('takes a task without a length for a short one', () => {
    assert.equal(startBy(makeTask({ minutes: null, due: '2026-12-22' })), '2026-12-19');
  });

  it('crosses the start of a month', () => {
    assert.equal(startBy(makeTask({ minutes: 25, due: '2027-01-02' })), '2026-12-30');
  });
});

describe('upcoming', () => {
  it('is empty for no tasks', () => {
    assert.deepEqual(upcoming([], TODAY, 5), []);
  });

  it('lists only open tasks that have a due date', () => {
    const tasks = [
      makeTask({ id: 'no-due' }),
      makeTask({ id: 'done', due: addDays(TODAY, 5), done: TODAY }),
      makeTask({ id: 'open', due: addDays(TODAY, 5) }),
    ];
    assert.deepEqual(
      upcoming(tasks, TODAY, 5).map((entry) => entry.task.id),
      ['open'],
    );
  });

  it('keeps tasks that are waiting or put away, because their deadline still comes', () => {
    const tasks = [
      makeTask({ id: 'waiting', due: addDays(TODAY, 5), waitingOn: 'Sam' }),
      makeTask({ id: 'put-away', due: addDays(TODAY, 6), reviewOn: addDays(TODAY, 2) }),
    ];
    assert.deepEqual(
      upcoming(tasks, TODAY, 5).map((entry) => entry.task.id),
      ['waiting', 'put-away'],
    );
  });

  it('sorts by start-by day, not by due date', () => {
    const shortDueSooner = makeTask({ id: 'short', minutes: 25, due: addDays(TODAY, 8) });
    const longDueLater = makeTask({ id: 'long', minutes: 480, due: addDays(TODAY, 10) });
    const entries = upcoming([shortDueSooner, longDueLater], TODAY, 5);
    assert.deepEqual(
      entries.map((entry) => [entry.task.id, entry.startBy]),
      [
        ['long', addDays(TODAY, 2)],
        ['short', addDays(TODAY, 5)],
      ],
    );
  });

  it('marks an entry late only when its start-by day is before today', () => {
    const startsToday = makeTask({ id: 'today', minutes: 25, due: addDays(TODAY, 3) });
    const shouldHaveStarted = makeTask({ id: 'late', minutes: 25, due: addDays(TODAY, 2) });
    const entries = upcoming([startsToday, shouldHaveStarted], TODAY, 5);
    assert.deepEqual(
      entries.map((entry) => [entry.task.id, entry.late]),
      [
        ['late', true],
        ['today', false],
      ],
    );
  });

  it('returns at most the limit, keeping the soonest', () => {
    const tasks = [
      makeTask({ id: 'third', due: addDays(TODAY, 9) }),
      makeTask({ id: 'first', due: addDays(TODAY, 4) }),
      makeTask({ id: 'second', due: addDays(TODAY, 6) }),
    ];
    assert.deepEqual(
      upcoming(tasks, TODAY, 2).map((entry) => entry.task.id),
      ['first', 'second'],
    );
    assert.deepEqual(upcoming(tasks, TODAY, 0), []);
  });
});
