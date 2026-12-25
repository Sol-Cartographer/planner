import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays } from '../../src/core/dates.ts';
import { LIST_DONE_STEP } from '../../src/core/minitasks.ts';
import {
  FIRST_TIMER_SECONDS,
  LOOK_ONLY_SECONDS,
  RUN_SIZE,
  buildRun,
  runLedBy,
  toCard,
} from '../../src/core/run.ts';
import type { RunCard } from '../../src/core/types.ts';
import { TODAY, makeTask } from '../helpers.ts';

/** The run as "role:id" pairs, which is all most tests need to compare. */
function outline(cards: RunCard[]): string[] {
  return cards.map((card) => `${card.role}:${card.task.id}`);
}

// Ranked in this order by due date: first, second, third, fourth.
const first = makeTask({ id: 'first', minutes: 60, due: addDays(TODAY, 1) });
const second = makeTask({ id: 'second', minutes: 45, due: addDays(TODAY, 2) });
const third = makeTask({ id: 'third', minutes: 30, due: addDays(TODAY, 3) });
const fourth = makeTask({ id: 'fourth', minutes: 30 });

const PACKING = [
  { text: 'Find the charger', done: true },
  { text: 'Fold the shirts', done: false },
  { text: 'Weigh the bag', done: false },
];

describe('RUN_SIZE', () => {
  it('grows with energy', () => {
    assert.deepEqual(RUN_SIZE, { low: 1, normal: 2, strong: 3 });
  });
});

describe('toCard', () => {
  it('shows the task as it is when it is not dreaded', () => {
    const task = makeTask({ step: 'Open the form.' });
    assert.deepEqual(toCard(task, 'main'), {
      task,
      role: 'main',
      step: 'Open the form.',
      miniIndex: null,
      seconds: FIRST_TIMER_SECONDS,
      dreaded: false,
    });
  });

  it('shows the next mini task as the step, and says which one it is', () => {
    const card = toCard(makeTask({ step: 'Open the suitcase.', miniTasks: PACKING }), 'main');
    assert.equal(card.step, 'Fold the shirts');
    assert.equal(card.miniIndex, 1);
  });

  it('asks for a last look once the whole list is ticked', () => {
    const miniTasks = PACKING.map((mini) => ({ ...mini, done: true }));
    const card = toCard(makeTask({ miniTasks }), 'main');
    assert.equal(card.step, LIST_DONE_STEP);
    assert.equal(card.miniIndex, null);
  });

  it('makes a dreaded task that was never started "look only"', () => {
    const task = makeTask({ step: 'Open the form.', flaggedDread: true });
    const card = toCard(task, 'main');
    assert.equal(card.step, 'Only look. Open the form.');
    assert.equal(card.seconds, LOOK_ONLY_SECONDS);
    assert.equal(card.dreaded, true);
  });

  it('asks for a look at a dreaded task that was never started, not for the first item of its list', () => {
    const task = makeTask({ step: 'Open the suitcase.', miniTasks: PACKING, flaggedDread: true });
    const card = toCard(task, 'main');
    assert.equal(card.step, 'Only look. Open the suitcase.');
    assert.equal(card.miniIndex, null);
    assert.equal(card.seconds, LOOK_ONLY_SECONDS);
  });

  it('goes on to the list once a dreaded task has been started', () => {
    const task = makeTask({ miniTasks: PACKING, flaggedDread: true, starts: 1 });
    const card = toCard(task, 'main');
    assert.equal(card.step, 'Fold the shirts');
    assert.equal(card.miniIndex, 1);
  });

  it('gives a dreaded task that was started before the normal timer and step', () => {
    const task = makeTask({ step: 'Open the form.', deferrals: 2, starts: 1 });
    const card = toCard(task, 'warmUp');
    assert.equal(card.step, 'Open the form.');
    assert.equal(card.seconds, FIRST_TIMER_SECONDS);
    assert.equal(card.dreaded, true);
  });
});

describe('buildRun', () => {
  it('is empty when nothing is available', () => {
    assert.deepEqual(buildRun([], 'strong', TODAY), []);
    assert.deepEqual(buildRun([makeTask({ waitingOn: 'Sam' })], 'strong', TODAY), []);
  });

  it('is only the main task on a low day', () => {
    assert.deepEqual(outline(buildRun([second, first, third], 'low', TODAY)), ['main:first']);
  });

  it('makes a single available task the main one at any energy', () => {
    assert.deepEqual(outline(buildRun([first], 'normal', TODAY)), ['main:first']);
    assert.deepEqual(outline(buildRun([first], 'strong', TODAY)), ['main:first']);
  });

  it('opens a normal day with the shortest quick task as warm-up', () => {
    const quick = makeTask({ id: 'quick', minutes: 10 });
    const quicker = makeTask({ id: 'quicker', minutes: 5 });
    const run = buildRun([first, second, quick, quicker], 'normal', TODAY);
    assert.deepEqual(outline(run), ['warmUp:quicker', 'main:first']);
  });

  it('breaks a tie between equally short warm-ups by rank', () => {
    const newer = makeTask({ id: 'newer', minutes: 5, created: '2026-12-10' });
    const older = makeTask({ id: 'older', minutes: 5, created: '2026-12-02' });
    const run = buildRun([first, newer, older], 'normal', TODAY);
    assert.deepEqual(outline(run), ['warmUp:older', 'main:first']);
  });

  it('does not count a task over ten minutes as quick', () => {
    const elevenMinutes = makeTask({ id: 'eleven', minutes: 11 });
    const run = buildRun([first, second, elevenMinutes], 'normal', TODAY);
    assert.deepEqual(outline(run), ['warmUp:second', 'main:first']);
  });

  it('takes a task without a length for one of 25 minutes, which is not quick', () => {
    const noLength = makeTask({ id: 'no-length', minutes: null });
    const quick = makeTask({ id: 'quick', minutes: 10 });
    assert.deepEqual(outline(buildRun([first, second, noLength], 'normal', TODAY)), ['warmUp:second', 'main:first']);
    assert.deepEqual(outline(buildRun([first, noLength, quick], 'normal', TODAY)), ['warmUp:quick', 'main:first']);
  });

  it('never warms up with a dreaded task because it is short', () => {
    const dreadedQuick = makeTask({ id: 'dreaded-quick', minutes: 5, flaggedDread: true });
    const run = buildRun([first, second, dreadedQuick], 'normal', TODAY);
    assert.deepEqual(outline(run), ['warmUp:second', 'main:first']);
  });

  it('falls back to the next ranked task when no task is quick', () => {
    const run = buildRun([third, first, second], 'normal', TODAY);
    assert.deepEqual(outline(run), ['warmUp:second', 'main:first']);
  });

  it('keeps the most urgent task as main even when it is the shortest', () => {
    const urgentQuick = makeTask({ id: 'urgent-quick', minutes: 5, due: TODAY });
    const run = buildRun([first, urgentQuick], 'normal', TODAY);
    assert.deepEqual(outline(run), ['warmUp:first', 'main:urgent-quick']);
  });

  it('adds the next ranked task as bonus on a strong day', () => {
    const run = buildRun([first, second, third, fourth], 'strong', TODAY);
    assert.deepEqual(outline(run), ['warmUp:second', 'main:first', 'bonus:third']);
  });

  it('skips the warm-up when choosing the bonus', () => {
    const quick = makeTask({ id: 'quick', minutes: 5 });
    const run = buildRun([first, second, third, quick], 'strong', TODAY);
    assert.deepEqual(outline(run), ['warmUp:quick', 'main:first', 'bonus:second']);
  });

  it('is shorter on a strong day with only two tasks', () => {
    const run = buildRun([first, second], 'strong', TODAY);
    assert.deepEqual(outline(run), ['warmUp:second', 'main:first']);
  });

  it('presents each card through toCard', () => {
    const dreaded = makeTask({ id: 'dreaded', flaggedDread: true, due: TODAY });
    const [card] = buildRun([dreaded], 'low', TODAY);
    assert.deepEqual(card, toCard(dreaded, 'main'));
  });
});

describe('runLedBy', () => {
  const quick = makeTask({ id: 'quick', minutes: 5 });
  const main = makeTask({ id: 'main', due: TODAY });
  const outside = makeTask({ id: 'outside', minutes: 60 });
  const run = [toCard(quick, 'warmUp'), toCard(main, 'main')];

  it('moves a card of the run to the front and keeps the others in their order', () => {
    assert.deepEqual(outline(runLedBy(run, main)), ['main:main', 'warmUp:quick']);
  });

  it('leaves the run as it is when the card is already first', () => {
    assert.deepEqual(runLedBy(run, quick), run);
  });

  it('puts a task from outside the run first, and the last card gives way so the run keeps its size', () => {
    assert.deepEqual(outline(runLedBy(run, outside)), ['main:outside', 'warmUp:quick']);
  });

  it('makes a run of one card when there was none', () => {
    assert.deepEqual(outline(runLedBy([], outside)), ['main:outside']);
  });

  it('leaves the given run as it was', () => {
    runLedBy(run, main);
    assert.deepEqual(outline(run), ['warmUp:quick', 'main:main']);
  });
});
