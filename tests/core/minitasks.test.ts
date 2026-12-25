import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  LIST_DONE_STEP,
  addMiniTasks,
  cleanWords,
  findMiniTask,
  isListDone,
  miniProgress,
  miniTasksFrom,
  moveMiniTask,
  nextMiniTask,
  putBackMiniTask,
  removeMiniTask,
  renameMiniTask,
  stepFor,
  stepLine,
  tickMiniTask,
  wordsTyped,
} from '../../src/core/minitasks.ts';
import type { MiniTask, Task } from '../../src/core/types.ts';
import { makeTask } from '../helpers.ts';

const open = (text: string): MiniTask => ({ text, done: false });
const done = (text: string): MiniTask => ({ text, done: true });

/** A task with these mini tasks. The list is frozen too, so a function that changes it in place fails loudly. */
function withList(...miniTasks: MiniTask[]): Task {
  return makeTask({ step: 'Open the cupboard.', miniTasks: Object.freeze(miniTasks) });
}

/** The words of a task's mini tasks, which is all most tests need to compare. */
function words(task: Task): string[] {
  return task.miniTasks.map((mini) => mini.text);
}

const PLACES_OUTSIDE = [-1, 3, 1.5, Number.NaN];

describe('cleanWords', () => {
  it('puts the words on one line with single spaces between them', () => {
    assert.equal(cleanWords('  buy \t oat\n milk '), 'buy oat milk');
  });
});

describe('miniTasksFrom', () => {
  it('makes one mini task of each text, not done yet', () => {
    assert.deepEqual(miniTasksFrom(['Buy milk', 'Buy bread']), [open('Buy milk'), open('Buy bread')]);
  });

  it('makes one of every line, and drops the blank ones', () => {
    assert.deepEqual(miniTasksFrom(['Buy milk\r\n\n  Buy   bread \n', '', '  ']), [open('Buy milk'), open('Buy bread')]);
  });

  it('takes the bullet, number or checkbox off a pasted line', () => {
    const pasted = ['- [ ] buy milk', '* buy milk', '1. buy milk', '  2) buy milk', '+ [ ]  buy milk', '- buy milk'];
    assert.deepEqual(miniTasksFrom([pasted.join('\n')]), pasted.map(() => open('buy milk')));
  });

  it('brings a pasted line that was ticked in as done', () => {
    assert.deepEqual(miniTasksFrom(['- [x] buy milk\n- [-] buy bread']), [done('buy milk'), done('buy bread')]);
  });

  it('drops a pasted bullet or checkbox with nothing after it', () => {
    assert.deepEqual(miniTasksFrom(['- buy milk\n-\n- [ ]\n- [x] ']), [open('buy milk')]);
  });

  it('keeps a dash or a number that is part of the words', () => {
    assert.deepEqual(miniTasksFrom(['Buy milk - the oat one', '3 eggs']), [open('Buy milk - the oat one'), open('3 eggs')]);
  });
});

describe('nextMiniTask', () => {
  it('is the first one not ticked, with its place in the list', () => {
    assert.deepEqual(nextMiniTask(withList(done('a'), open('b'), open('c'))), { index: 1, text: 'b' });
  });

  it('goes back to one that was passed over', () => {
    assert.deepEqual(nextMiniTask(withList(open('a'), done('b'))), { index: 0, text: 'a' });
  });

  it('is null when all are ticked and when there are none', () => {
    assert.equal(nextMiniTask(withList(done('a'))), null);
    assert.equal(nextMiniTask(withList()), null);
  });
});

describe('miniProgress', () => {
  it('counts those done and all of them', () => {
    assert.deepEqual(miniProgress(withList(done('a'), open('b'), done('c'))), { done: 2, total: 3 });
    assert.deepEqual(miniProgress(withList(open('a'))), { done: 0, total: 1 });
  });

  it('is null for a task without mini tasks, which has no list to be along on', () => {
    assert.equal(miniProgress(withList()), null);
  });
});

describe('isListDone', () => {
  const cases: [string, MiniTask[], boolean][] = [
    ['all of it is ticked', [done('a'), done('b')], true],
    ['one is open', [done('a'), open('b')], false],
    ['there is none', [], false],
  ];
  for (const [when, minis, isDone] of cases) {
    it(`is ${isDone} when ${when}`, () => assert.equal(isListDone(withList(...minis)), isDone));
  }
});

describe('stepFor', () => {
  it('is the task’s own first step when it has no mini tasks', () => {
    assert.deepEqual(stepFor(withList()), { step: 'Open the cupboard.', miniIndex: null });
  });

  it('is the next mini task, and says which one it stands for', () => {
    assert.deepEqual(stepFor(withList(done('a'), open('b'))), { step: 'b', miniIndex: 1 });
  });

  it('asks for a last look when every mini task is ticked, and stands for none of them', () => {
    assert.deepEqual(stepFor(withList(done('a'), done('b'))), { step: LIST_DONE_STEP, miniIndex: null });
  });
});

describe('stepLine', () => {
  it('says that the step is what to begin with', () => {
    assert.equal(stepLine('Open the form.'), 'First: Open the form.');
  });

  it('leaves the words for a finished list as they are, since nothing on it comes first any more', () => {
    assert.equal(stepLine(LIST_DONE_STEP), LIST_DONE_STEP);
  });
});

describe('addMiniTasks', () => {
  it('adds to the end of the list', () => {
    const task = addMiniTasks(withList(done('a')), ['b', '- [x] c\n- d']);
    assert.deepEqual(task.miniTasks, [done('a'), open('b'), done('c'), open('d')]);
  });

  it('gives the task back as it was when there is nothing to add', () => {
    const task = withList(open('a'));
    assert.equal(addMiniTasks(task, []), task);
    assert.equal(addMiniTasks(task, ['', ' \n- ']), task);
  });
});

describe('tickMiniTask', () => {
  it('ticks the one at that place and takes the tick off again', () => {
    const ticked = tickMiniTask(withList(open('a'), open('b')), 1, true);
    assert.deepEqual(ticked.miniTasks, [open('a'), done('b')]);
    assert.deepEqual(tickMiniTask(ticked, 1, false).miniTasks, [open('a'), open('b')]);
  });

  it('ticks only one of two with the same words', () => {
    assert.deepEqual(tickMiniTask(withList(open('a'), open('a')), 1, true).miniTasks, [open('a'), done('a')]);
  });
});

describe('wordsTyped', () => {
  const typed: [string, string, string, string][] = [
    ['puts them on one line', 'a', ' other \n words ', 'other words'],
    ['takes the marks off words that were pasted in', 'a', '- [x] other', 'other'],
    ['leaves the same words as they were, even when they begin like a list', '1. Open the form', '1. Open  the form ', '1. Open the form'],
  ];
  for (const [what, was, text, words] of typed) {
    it(what, () => assert.equal(wordsTyped(text, was), words));
  }

  it('leaves the words as they were when nothing is left of them', () => {
    for (const blank of ['', '  ', '\n', '- [ ]']) assert.equal(wordsTyped(blank, 'a'), 'a');
  });
});

describe('renameMiniTask', () => {
  it('changes the words and keeps the tick', () => {
    assert.deepEqual(renameMiniTask(withList(done('a'), open('b')), 0, 'other').miniTasks, [done('other'), open('b')]);
  });
});

describe('removeMiniTask', () => {
  it('takes out the one at that place', () => {
    assert.deepEqual(words(removeMiniTask(withList(open('a'), open('b'), open('c')), 1)), ['a', 'c']);
  });
});

describe('moveMiniTask', () => {
  const task = withList(open('a'), done('b'), open('c'));

  it('moves one place up or down, and the tick goes along', () => {
    assert.deepEqual(moveMiniTask(task, 1, -1).miniTasks, [done('b'), open('a'), open('c')]);
    assert.deepEqual(moveMiniTask(task, 1, 1).miniTasks, [open('a'), open('c'), done('b')]);
  });

  it('changes nothing at either end of the list', () => {
    assert.equal(moveMiniTask(task, 0, -1), task);
    assert.equal(moveMiniTask(task, 2, 1), task);
  });
});

describe('findMiniTask', () => {
  const cases: [string, Task, number | null][] = [
    ['stays where it was seen', withList(open('a'), open('b'), open('c')), 1],
    ['is found further down when one was put in above', withList(open('new'), open('a'), open('b')), 2],
    ['is found further up when one above was taken off', withList(open('b'), open('c')), 0],
    ['is the nearest of several with the same words', withList(open('b'), open('a'), open('c'), open('b')), 0],
    ['is the later of two that are as near', withList(open('b'), open('a'), open('b')), 2],
    ['is nowhere once its words are gone', withList(open('a'), open('c')), null],
  ];
  for (const [what, task, place] of cases) {
    it(what, () => assert.equal(findMiniTask(task, 'b', 1), place));
  }
});

describe('putBackMiniTask', () => {
  it('undoes a removal, remarks included', () => {
    const task = withList(open('a'), { ...done('b'), remarks: ['  in the drawer'] }, open('c'));
    const removed = removeMiniTask(task, 1);
    assert.deepEqual(putBackMiniTask(removed, 1, { ...done('b'), remarks: ['  in the drawer'] }), task);
  });

  it('puts it last when the list has become shorter', () => {
    assert.deepEqual(words(putBackMiniTask(withList(open('a')), 5, open('b'))), ['a', 'b']);
  });
});

describe('every change to the list', () => {
  it('gives the task back as it was for a place outside the list', () => {
    const task = withList(open('a'), open('b'), open('c'));
    for (const place of PLACES_OUTSIDE) {
      assert.equal(tickMiniTask(task, place, true), task);
      assert.equal(renameMiniTask(task, place, 'other'), task);
      assert.equal(removeMiniTask(task, place), task);
      assert.equal(moveMiniTask(task, place, 1), task);
      assert.equal(moveMiniTask(task, place, -1), task);
    }
  });

  it('changes nothing but the list, and leaves the given task as it was', () => {
    const task = withList(open('a'), open('b'));
    const before = structuredClone(task);
    const changed = [
      addMiniTasks(task, ['c']),
      tickMiniTask(task, 0, true),
      renameMiniTask(task, 0, 'other'),
      removeMiniTask(task, 0),
      moveMiniTask(task, 0, 1),
    ];
    for (const result of changed) {
      assert.notDeepEqual(result.miniTasks, before.miniTasks);
      assert.deepEqual({ ...result, miniTasks: before.miniTasks }, before);
    }
    assert.deepEqual(task, before);
  });
});
