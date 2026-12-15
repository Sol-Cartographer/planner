import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dreadRecord } from '../../src/core/dread.ts';
import { makeTask } from '../helpers.ts';

describe('dreadRecord', () => {
  it('is empty, with no averages, when there are no tasks', () => {
    assert.deepEqual(dreadRecord([], 5), {
      entries: [],
      averageExpected: null,
      averageFelt: null,
    });
  });

  it('counts only finished tasks that have both ratings', () => {
    const tasks = [
      makeTask({ title: 'Complete', done: '2026-12-10', expected: 8, felt: 3 }),
      makeTask({ title: 'Still open', expected: 8, felt: 3 }),
      makeTask({ title: 'No felt', done: '2026-12-11', expected: 8 }),
      makeTask({ title: 'No expected', done: '2026-12-12', felt: 3 }),
    ];
    assert.deepEqual(dreadRecord(tasks, 5), {
      entries: [{ title: 'Complete', expected: 8, felt: 3 }],
      averageExpected: 8,
      averageFelt: 3,
    });
  });

  it('lists the most recently finished first', () => {
    const tasks = [
      makeTask({ title: 'Oldest', done: '2026-11-30', expected: 7, felt: 2 }),
      makeTask({ title: 'Newest', done: '2026-12-12', expected: 9, felt: 4 }),
      makeTask({ title: 'Middle', done: '2026-12-01', expected: 6, felt: 6 }),
    ];
    assert.deepEqual(
      dreadRecord(tasks, 5).entries.map((entry) => entry.title),
      ['Newest', 'Middle', 'Oldest'],
    );
  });

  it('keeps the given order for tasks finished on the same day', () => {
    const tasks = [
      makeTask({ title: 'First', done: '2026-12-12', expected: 7, felt: 2 }),
      makeTask({ title: 'Second', done: '2026-12-12', expected: 9, felt: 4 }),
    ];
    assert.deepEqual(
      dreadRecord(tasks, 5).entries.map((entry) => entry.title),
      ['First', 'Second'],
    );
  });

  it('keeps at most the limit and averages only what it keeps', () => {
    const tasks = [
      makeTask({ title: 'Old', done: '2026-11-01', expected: 1, felt: 10 }),
      makeTask({ title: 'Recent', done: '2026-12-10', expected: 8, felt: 2 }),
      makeTask({ title: 'Latest', done: '2026-12-12', expected: 9, felt: 4 }),
    ];
    assert.deepEqual(dreadRecord(tasks, 2), {
      entries: [
        { title: 'Latest', expected: 9, felt: 4 },
        { title: 'Recent', expected: 8, felt: 2 },
      ],
      averageExpected: 8.5,
      averageFelt: 3,
    });
  });

  it('rounds the averages to one decimal', () => {
    const tasks = [
      makeTask({ done: '2026-12-10', expected: 8, felt: 3 }),
      makeTask({ done: '2026-12-11', expected: 7, felt: 3 }),
      makeTask({ done: '2026-12-12', expected: 7, felt: 2 }),
    ];
    const record = dreadRecord(tasks, 5);
    assert.equal(record.averageExpected, 7.3);
    assert.equal(record.averageFelt, 2.7);
  });

  it('is empty for a limit of zero', () => {
    const tasks = [makeTask({ done: '2026-12-10', expected: 8, felt: 3 })];
    assert.deepEqual(dreadRecord(tasks, 0), {
      entries: [],
      averageExpected: null,
      averageFelt: null,
    });
  });
});
