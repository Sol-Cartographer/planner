import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  NO_TIDY_CONSENT,
  holdsId,
  otherShelf,
  planMoves,
  shelfFor,
  shouldAskTidy,
  tidyOffer,
  withoutShadowed,
} from '../../src/core/tidy.ts';
import { TODAY, makeTask } from '../helpers.ts';

const open = (id: string) => makeTask({ id });
const finished = (id: string) => makeTask({ id, done: TODAY });

describe('shelfFor', () => {
  it('keeps an open task on the tasks shelf', () => {
    assert.equal(shelfFor(open('a')), 'tasks');
  });

  it('puts a finished task in the archive', () => {
    assert.equal(shelfFor(finished('a')), 'archive');
  });
});

describe('otherShelf', () => {
  it('names the shelf a note would come from', () => {
    assert.equal(otherShelf('tasks'), 'archive');
    assert.equal(otherShelf('archive'), 'tasks');
  });
});

describe('holdsId', () => {
  it('finds an id whatever its capitals, as a file system would', () => {
    assert.equal(holdsId(['Call Sam'], 'call sam'), true);
    assert.equal(holdsId(['Call Sam'], 'Call Sam'), true);
  });

  it('does not find an id that is not there', () => {
    assert.equal(holdsId(['Call Sam'], 'Call Sam 2'), false);
    assert.equal(holdsId([], 'Call Sam'), false);
  });
});

describe('withoutShadowed', () => {
  it('keeps the archive notes that have no twin on the tasks shelf, in order', () => {
    assert.deepEqual(withoutShadowed(['a', 'b', 'c'], ['b']), ['a', 'c']);
  });

  it('treats names that differ only in capitals as the same note', () => {
    assert.deepEqual(withoutShadowed(['Call Sam', 'Taxes'], ['call sam']), ['Taxes']);
  });

  it('keeps everything when the tasks shelf is empty', () => {
    assert.deepEqual(withoutShadowed(['a', 'b'], []), ['a', 'b']);
  });
});

describe('planMoves', () => {
  it('moves nothing when every note is on its shelf', () => {
    const moves = planMoves([open('a'), finished('b')], { tasks: ['a'], archive: ['b'] });
    assert.deepEqual(moves, { toArchive: [], toTasks: [] });
  });

  it('sends a finished task on the tasks shelf to the archive', () => {
    const moves = planMoves([open('a'), finished('b')], { tasks: ['a', 'b'], archive: [] });
    assert.deepEqual(moves, { toArchive: ['b'], toTasks: [] });
  });

  it('brings a reopened task back from the archive', () => {
    const moves = planMoves([open('a'), finished('b')], { tasks: [], archive: ['a', 'b'] });
    assert.deepEqual(moves, { toArchive: [], toTasks: ['a'] });
  });

  it('never moves an id that is on both shelves, whichever way it would go', () => {
    const shelves = { tasks: ['a', 'b'], archive: ['a', 'b'] };
    assert.deepEqual(planMoves([open('a'), finished('b')], shelves), { toArchive: [], toTasks: [] });
  });

  it('compares ids without regard to capitals, so a twin in other capitals also blocks a move', () => {
    const blocked = planMoves([finished('Call Sam')], { tasks: ['Call Sam'], archive: ['call sam'] });
    assert.deepEqual(blocked, { toArchive: [], toTasks: [] });

    const found = planMoves([finished('Call Sam')], { tasks: ['call sam'], archive: [] });
    assert.deepEqual(found, { toArchive: ['Call Sam'], toTasks: [] });
  });

  it('follows the order of the tasks, not of the shelves', () => {
    const tasks = [finished('c'), open('z'), finished('a'), open('y')];
    const moves = planMoves(tasks, { tasks: ['a', 'c'], archive: ['y', 'z'] });
    assert.deepEqual(moves, { toArchive: ['c', 'a'], toTasks: ['z', 'y'] });
  });

  it('leaves alone a task that has no note on either shelf', () => {
    assert.deepEqual(planMoves([finished('a'), open('b')], { tasks: [], archive: [] }), { toArchive: [], toTasks: [] });
  });
});

describe('tidyOffer', () => {
  it('is nothing when there is nothing to move', () => {
    assert.equal(tidyOffer(0, 0), null);
  });

  it('says how many finished tasks and daily logs it would move', () => {
    assert.deepEqual(tidyOffer(3, 0), { finished: 3, dailyLogs: 0 });
    assert.deepEqual(tidyOffer(0, 12), { finished: 0, dailyLogs: 12 });
    assert.deepEqual(tidyOffer(3, 12), { finished: 3, dailyLogs: 12 });
  });
});

describe('shouldAskTidy', () => {
  it('asks someone who has never been asked', () => {
    assert.equal(shouldAskTidy(NO_TIDY_CONSENT, '0.4.0'), true);
  });

  it('does not ask again in the version where the answer was "not now"', () => {
    assert.equal(shouldAskTidy({ answer: 'notNow', version: '0.4.0' }, '0.4.0'), false);
  });

  it('asks once more after an update when the answer was "not now"', () => {
    assert.equal(shouldAskTidy({ answer: 'notNow', version: '0.4.0' }, '0.4.1'), true);
  });

  it('never asks again after a yes, in that version or a later one', () => {
    assert.equal(shouldAskTidy({ answer: 'yes', version: '0.4.0' }, '0.4.0'), false);
    assert.equal(shouldAskTidy({ answer: 'yes', version: '0.4.0' }, '0.5.0'), false);
  });
});
