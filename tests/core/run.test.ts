import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays } from '../../src/core/dates.ts';
import { LIST_DONE_STEP } from '../../src/core/minitasks.ts';
import {
  FIRST_TIMER_SECONDS,
  LOOK_ONLY_SECONDS,
  RUN_SIZE,
  broughtUp,
  buildRun,
  runLedBy,
  startSeconds,
  toCard,
  toppedUp,
  withCardBack,
  withTask,
  withoutCard,
  withoutIdleCards,
} from '../../src/core/run.ts';
import type { RunCard, Task } from '../../src/core/types.ts';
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
      seconds: null,
      dreaded: false,
      lastDone: null,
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
    assert.equal(card.seconds, null);
    assert.equal(card.dreaded, true);
  });
});

describe('how long Start runs', () => {
  const plain = toCard(makeTask(), 'main');
  const own = toCard(makeTask({ timer: 12 }), 'main');
  const look = toCard(makeTask({ timer: 12, flaggedDread: true }), 'main');
  const smaller = { ...plain, seconds: FIRST_TIMER_SECONDS };
  const cases: [string, RunCard, number, number][] = [
    ['is as long as usual', plain, 15, 15],
    ['is as long as its task says', own, 15, 12],
    ['stays two minutes for a look', look, 15, 2],
    ['is less than usual for a step that was made smaller', smaller, 15, 5],
    ['is never more than usual for a step that was made smaller', smaller, 3, 3],
  ];
  for (const [what, card, usual, minutes] of cases) {
    it(what, () => assert.equal(startSeconds(card, usual), minutes * 60));
  }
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

describe('withTask', () => {
  const packing = makeTask({ step: 'Open the suitcase.', miniTasks: PACKING });
  /** The card as "I'm stuck" leaves it. */
  const smaller = { ...toCard(packing, 'main'), step: 'Touch the suitcase.', miniIndex: null, seconds: LOOK_ONLY_SECONDS };

  it('takes the newest copy of the task, and with it whether it is dreaded', () => {
    const task = makeTask({ title: 'Pack the bag', flaggedDread: true });
    const card = withTask(toCard(makeTask(), 'main'), task);
    assert.equal(card.task, task);
    assert.equal(card.dreaded, true);
  });

  const notSteps: [string, Partial<Task>][] = [
    ['its title', { title: 'Pack the bag' }],
    ['its due date', { due: TODAY }],
    ['a start', { starts: 1, lastStarted: TODAY }],
    ['a remark under a mini task', { miniTasks: PACKING.map((mini) => ({ ...mini, remarks: ['  the blue ones'] })) }],
  ];
  for (const [what, change] of notSteps) {
    it(`keeps a step that was made smaller through a change to ${what}`, () => {
      assert.equal(withTask(smaller, { ...packing, ...change }).step, 'Touch the suitcase.');
    });
  }

  it('shows the next mini task once the one on the card is ticked', () => {
    const miniTasks = PACKING.map((mini, index) => (index === 1 ? { ...mini, done: true } : mini));
    const card = withTask(toCard(packing, 'main'), { ...packing, miniTasks });
    assert.equal(card.step, 'Weigh the bag');
    assert.equal(card.miniIndex, 2);
  });

  it('shows the task’s own first step when that was rewritten', () => {
    const card = withTask(toCard(makeTask({ step: 'Open the form.' }), 'main'), makeTask({ step: 'Find the form.' }));
    assert.equal(card.step, 'Find the form.');
  });

  it('leaves a look a look when its timer starts', () => {
    const dreaded = makeTask({ step: 'Open the form.', flaggedDread: true });
    const card = withTask(toCard(dreaded, 'main'), { ...dreaded, starts: 1, lastStarted: TODAY });
    assert.equal(card.step, 'Only look. Open the form.');
    assert.equal(card.seconds, LOOK_ONLY_SECONDS);
  });

  it('leaves a shorter timer as it is, also when the steps change', () => {
    assert.equal(withTask(smaller, makeTask({ step: 'Find the form.' })).seconds, LOOK_ONLY_SECONDS);
  });
});

describe('toppedUp', () => {
  it('adds the most pressing tasks that are not in the run, up to the size of the day', () => {
    const run = [toCard(fourth, 'main')];
    const topped = toppedUp(run, [first, second, third, fourth], 'strong', TODAY);
    assert.deepEqual(outline(topped), ['main:fourth', 'bonus:first', 'bonus:second']);
  });

  it('takes nothing out of a run that is longer than the day', () => {
    const run = [toCard(first, 'main'), toCard(second, 'bonus')];
    assert.deepEqual(outline(toppedUp(run, [first, second, third], 'low', TODAY)), ['main:first', 'bonus:second']);
  });

  it('builds the run when there is none', () => {
    assert.deepEqual(toppedUp([], [first, second], 'normal', TODAY), buildRun([first, second], 'normal', TODAY));
  });
});

describe('a card brought onto the screen, or taken out', () => {
  const run = [toCard(first, 'warmUp'), toCard(second, 'main'), toCard(third, 'bonus')];

  it('moves up, and those it passes stay ahead of it in their order', () => {
    assert.deepEqual(outline(broughtUp(run, 0, third)), ['bonus:third', 'warmUp:first', 'main:second']);
  });

  it('leaves the cards already dealt with where they are', () => {
    assert.deepEqual(outline(broughtUp(run, 1, third)), ['warmUp:first', 'bonus:third', 'main:second']);
  });

  it('is put in when it is not in the run, and no card is lost', () => {
    assert.deepEqual(outline(broughtUp(run, 1, fourth)), ['warmUp:first', 'main:fourth', 'main:second', 'bonus:third']);
  });

  it('comes back as a new card when its task was dealt with before', () => {
    assert.deepEqual(outline(broughtUp(run, 1, first)), ['warmUp:first', 'main:first', 'main:second', 'bonus:third']);
  });

  it('can be put back in its place, whether it went from there or was dealt with', () => {
    const [, card] = run as [RunCard, RunCard, RunCard];
    assert.deepEqual(withCardBack(run, 1, card), run);
    assert.deepEqual(withCardBack(withoutCard(run, 1, 'second'), 1, card), run);
  });

  it('goes when it is on screen or still to come, and stays once it was dealt with', () => {
    assert.deepEqual(outline(withoutCard(run, 1, 'second')), ['warmUp:first', 'bonus:third']);
    assert.deepEqual(outline(withoutCard(run, 1, 'first')), outline(run));
  });

  it('goes with the others that cannot be worked on any more', () => {
    const finished = { ...first, done: TODAY };
    const putAway = { ...second, reviewOn: addDays(TODAY, 1) };
    const waiting = { ...third, waitingOn: 'Sam' };
    const changed = [toCard(finished, 'warmUp'), toCard(putAway, 'main'), toCard(waiting, 'bonus'), toCard(fourth, 'bonus')];
    assert.deepEqual(outline(withoutIdleCards(changed, 0, TODAY)), ['bonus:fourth']);
    assert.deepEqual(outline(withoutIdleCards(changed, 1, TODAY)), ['warmUp:first', 'bonus:fourth']);
  });
});
