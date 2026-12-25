import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { finishTask, undoChange } from '../../src/core/finishing.ts';
import type { Finish } from '../../src/core/finishing.ts';
import { deferTask, putAway } from '../../src/core/tasks.ts';
import type { Task } from '../../src/core/types.ts';
import { TODAY, makeTask } from '../helpers.ts';

const TOMORROW = '2026-12-16';
const MOMENT = `${TODAY}T09:12:00`;

const FINISH: Finish = { today: TODAY, moment: MOMENT, knownDone: null, leftOff: '' };

/** A chore in the middle of its round: put off, begun, half ticked. */
const PLANTS = makeTask({
  title: 'Water the plants',
  comesBack: 'every week',
  due: TODAY,
  miniTasks: [
    { text: 'Fill the can', done: true, remarks: ['  the green one'] },
    { text: 'The hall', done: false },
  ],
  deferrals: 2,
  lastDeferred: '2026-12-13',
  flaggedDread: true,
  expected: 8,
  felt: 4,
  starts: 3,
  lastStarted: TODAY,
  pickUp: 'The hall is still dry.',
});

describe('finishTask', () => {
  it('finishes a task that is done once for good, and says when', () => {
    assert.deepEqual(finishTask(makeTask(), FINISH), makeTask({ done: TODAY, lastDone: MOMENT }));
  });

  it('puts one that comes back away until then, as new, with how it felt and what the person said about it', () => {
    assert.deepEqual(finishTask(PLANTS, { ...FINISH, leftOff: PLANTS.pickUp }), {
      ...PLANTS,
      due: '2026-12-22',
      reviewOn: '2026-12-21',
      lastDone: MOMENT,
      miniTasks: [
        { text: 'Fill the can', done: false, remarks: ['  the green one'] },
        { text: 'The hall', done: false },
      ],
      deferrals: 0,
      lastDeferred: null,
      expected: null,
      starts: 0,
      pickUp: '',
    });
  });

  it('keeps a line for next time that is not the one the card had', () => {
    const finished = finishTask({ ...PLANTS, pickUp: 'Less water for the fern.' }, { ...FINISH, leftOff: PLANTS.pickUp });
    assert.equal(finished.pickUp, 'Less water for the fern.');
  });

  it('counts from the day it is finished for, also when the clock is past midnight', () => {
    const { reviewOn, lastDone } = finishTask({ ...PLANTS, due: null }, { ...FINISH, moment: `${TOMORROW}T00:20:00` });
    assert.deepEqual([reviewOn, lastDone], ['2026-12-22', `${TOMORROW}T00:20:00`]);
  });

  describe('of a task that was finished elsewhere since its card was made', () => {
    const elsewhere: [string, Partial<Task>][] = [
      ['for good', { done: '2026-12-14' }],
      ['for this time, today', { lastDone: `${TODAY}T08:00:00`, reviewOn: '2026-12-21', due: '2026-12-22' }],
      ['for this time, the day before', { lastDone: '2026-12-14T22:00:00', reviewOn: '2026-12-21', due: '2026-12-22' }],
    ];
    for (const [what, changes] of elsewhere) {
      it(`changes nothing when that was ${what}`, () => {
        const task = { ...PLANTS, ...changes };
        assert.equal(finishTask(task, { ...FINISH, knownDone: '2026-12-08T10:00:00' }), task);
      });
    }

    it('counts all the same when it is back by now', () => {
      const back = { ...PLANTS, comesBack: 'every day', due: null, lastDone: '2026-12-14T22:00:00', reviewOn: TODAY };
      assert.equal(finishTask(back, FINISH).reviewOn, TOMORROW);
    });
  });

  it('counts for one that was put away elsewhere, and not finished', () => {
    const putOff = putAway(deferTask(PLANTS, TODAY), TODAY);
    assert.equal(finishTask(putOff, FINISH).due, '2026-12-22');
  });
});

describe('undoChange', () => {
  const after = finishTask(PLANTS, FINISH);

  it('puts back all that a finish changed, the ticks among it', () => {
    assert.deepEqual(undoChange(after, PLANTS, after), PLANTS);
  });

  it('puts back all that “Not today” changed', () => {
    const putOff = putAway(deferTask(PLANTS, TODAY), TODAY);
    assert.deepEqual(undoChange(putOff, PLANTS, putOff), PLANTS);
  });

  it('keeps whatever was written since, in the very fields it changed too', () => {
    const written = { ...after, title: 'Water the ferns', due: '2026-12-30', pickUp: 'Ask Ana.' };
    assert.deepEqual(undoChange(written, PLANTS, after), { ...PLANTS, title: 'Water the ferns', due: '2026-12-30', pickUp: 'Ask Ana.' });
  });

  it('finds the ticks by their words, on a list that was changed since', () => {
    const [can, hall] = after.miniTasks as [Task['miniTasks'][number], Task['miniTasks'][number]];
    const written = { ...after, miniTasks: [{ text: 'Take the key', done: false }, { ...hall, done: true }, can] };
    const ticks = undoChange(written, PLANTS, after).miniTasks.map(({ text, done }) => [text, done]);
    assert.deepEqual(ticks, [['Take the key', false], ['The hall', true], ['Fill the can', true]]);
  });
});
