import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  addMiniTasks,
  moveMiniTask,
  removeMiniTask,
  renameMiniTask,
  tickMiniTask,
} from '../../src/core/minitasks.ts';
import type { MiniTask, Task } from '../../src/core/types.ts';
import { readBody, writeBody } from '../../src/store/taskbody.ts';
import { makeTask } from '../helpers.ts';

const open = (text: string): MiniTask => ({ text, done: false });

/** A body from its lines. */
const body = (...lines: string[]) => lines.join('\n');

/** The body after a change to its task. */
function after(existing: string, change: (task: Task) => Task): string {
  return writeBody(existing, change(makeTask(readBody(existing))));
}

describe('writeBody', () => {
  describe('ticking', () => {
    const existing = body('- [ ] a', '- [x] b', '- [-] c', '');

    it('changes only the mark of that line', () => {
      assert.equal(after(existing, (task) => tickMiniTask(task, 0, true)), body('- [x] a', '- [x] b', '- [-] c', ''));
      assert.equal(after(existing, (task) => tickMiniTask(task, 1, false)), body('- [ ] a', '- [ ] b', '- [-] c', ''));
      assert.equal(after(existing, (task) => tickMiniTask(task, 2, false)), body('- [ ] a', '- [x] b', '- [ ] c', ''));
    });

    it('keeps the indentation, the bullet and the spacing as they were typed', () => {
      assert.equal(after('\t*  [ ]  a   b ', (task) => tickMiniTask(task, 0, true)), '\t*  [x]  a   b ');
    });

    it('ticks the right one of two with the same words', () => {
      assert.equal(after('- [ ] a\n* [ ] a', (task) => tickMiniTask(task, 1, true)), '- [ ] a\n* [x] a');
    });
  });

  describe('renaming', () => {
    it('rewrites the words where they stand', () => {
      const existing = body('Intro', '1. [-] a', 'Between', '2. [ ] b');
      assert.equal(after(existing, (task) => renameMiniTask(task, 0, 'other')), body('Intro', '1. [-] other', 'Between', '2. [ ] b'));
    });

    it('rewrites the right one of two with the same words', () => {
      const existing = body('- [ ] a', 'Between', '* [ ] a');
      assert.equal(after(existing, (task) => renameMiniTask(task, 0, 'other')), body('- [ ] other', 'Between', '* [ ] a'));
      assert.equal(after(existing, (task) => renameMiniTask(task, 1, 'other')), body('- [ ] a', 'Between', '* [ ] other'));
    });

    it('can go with a tick in one go', () => {
      const change = (task: Task) => tickMiniTask(renameMiniTask(task, 0, 'other'), 0, true);
      assert.equal(after('  - [ ] a\n- [ ] b', change), '  - [x] other\n- [ ] b');
    });

    it('is not what happens to a line that went from one place while a new one came in another', () => {
      const existing = body('* [ ] a', 'Between', '- [ ] b');
      const newAtTheEnd = (task: Task) => addMiniTasks(removeMiniTask(task, 0), ['new']);
      const newAtTheTop = (task: Task) => ({ ...task, miniTasks: [open('new'), ...removeMiniTask(task, 1).miniTasks] });
      assert.equal(after(existing, newAtTheEnd), body('Between', '- [ ] b', '- [ ] new'));
      assert.equal(after(existing, newAtTheTop), body('* [ ] new', '* [ ] a', 'Between'));
    });
  });

  describe('removing', () => {
    it('takes out that line and leaves the others', () => {
      const existing = body('Intro', '', '- [ ] a', '* [x] b', '- [ ] c', '', 'Outro');
      assert.equal(after(existing, (task) => removeMiniTask(task, 1)), body('Intro', '', '- [ ] a', '- [ ] c', '', 'Outro'));
    });

    it('closes up the blank lines the last one leaves behind', () => {
      assert.equal(after('Intro\n\n- [ ] a\n\nOutro\n', (task) => removeMiniTask(task, 0)), 'Intro\n\nOutro\n');
      assert.equal(after('Intro\n\n- [ ] a\n', (task) => removeMiniTask(task, 0)), 'Intro\n');
    });

    it('leaves room for it to be put back, with its number', () => {
      const existing = body('1. [x] a', '2. [ ] b', '3. [ ] c');
      const without = after(existing, (task) => removeMiniTask(task, 1));
      assert.equal(writeBody(without, readBody(existing)), existing);
    });
  });

  describe('adding', () => {
    const add = (task: Task) => addMiniTasks(task, ['new', '- [x] newer']);

    it('puts new ones below the one before them, with its indentation and bullet', () => {
      assert.equal(after('- [ ] a\n\t* [-] b\n\nOutro', add), '- [ ] a\n\t* [-] b\n\t* [ ] new\n\t* [x] newer\n\nOutro');
    });

    it('counts on in a numbered list', () => {
      assert.equal(after('8. [ ] a\n9. [ ] b', add), '8. [ ] a\n9. [ ] b\n10. [ ] new\n11. [x] newer');
    });

    it('puts one at the top of the list above the first, looking like it', () => {
      const first = (task: Task) => ({ ...task, miniTasks: [open('new'), ...task.miniTasks] });
      assert.equal(after('Intro\n* [x] a\n- [ ] b', first), 'Intro\n* [ ] new\n* [x] a\n- [ ] b');
      assert.equal(after('1. [ ] a\n2. [ ] b', first), '1. [ ] new\n1. [ ] a\n2. [ ] b');
    });

    it('puts one with the same words as the last below it, and leaves the last as it was', () => {
      assert.equal(after('* [-] a\n  remark', (task) => addMiniTasks(task, ['a'])), '* [-] a\n  remark\n* [ ] a');
    });

    it('starts a list after a blank line at the end of a note that has none', () => {
      assert.equal(after('\nStopped at page two.\n', add), '\nStopped at page two.\n\n- [ ] new\n- [x] newer\n');
      assert.equal(after('  - indented', add), '  - indented\n\n- [ ] new\n- [x] newer');
    });

    it('writes only the list in an empty note', () => {
      assert.equal(after('', add), '- [ ] new\n- [x] newer');
      assert.equal(after('\n', add), '\n- [ ] new\n- [x] newer');
    });
  });

  describe('moving', () => {
    const existing = body('Intro', '', '- [ ] a', 'Between', '\t* [-] b', '', 'Outro');

    it('lets the two lines change places, each as it was written, and moves nothing else', () => {
      const moved = body('Intro', '', '\t* [-] b', 'Between', '- [ ] a', '', 'Outro');
      assert.equal(after(existing, (task) => moveMiniTask(task, 0, 1)), moved);
      assert.equal(after(existing, (task) => moveMiniTask(task, 1, -1)), moved);
    });

    it('is undone by moving back', () => {
      const there = after(existing, (task) => moveMiniTask(task, 0, 1));
      assert.equal(after(there, (task) => moveMiniTask(task, 0, 1)), existing);
    });
  });

  it('puts the text first when a line of it would become a remark where it stands', () => {
    const existing = body('    - [ ] a', '  text further in', '- [ ] b', 'Outro');
    assert.equal(after(existing, (task) => moveMiniTask(task, 0, 1)), body('  text further in', 'Outro', '', '- [ ] b', '    - [ ] a'));
  });

  describe('new free text', () => {
    const say = (pickUp: string) => (task: Task) => ({ ...task, pickUp });

    it('goes first, with the checkbox lines after a blank line, each as it was written', () => {
      const existing = body('', 'Old words.', '* [-] a', 'More of them.', '\t1. [ ] b', '');
      assert.equal(after(existing, say('New words.')), body('', 'New words.', '', '* [-] a', '\t1. [ ] b', ''));
    });

    it('goes above a list that stood alone', () => {
      assert.equal(after('\n- [ ] a\n', say('New words.')), '\nNew words.\n\n- [ ] a\n');
    });

    it('is not new when only the space around it differs', () => {
      assert.equal(after('  Old words.\n- [ ] a', say(' Old words.\n')), '  Old words.\n- [ ] a');
    });

    it('takes the place of the old when there are no mini tasks', () => {
      assert.equal(after('\nOld words.\n', say('New words.\nOn two lines.')), '\nNew words.\nOn two lines.\n');
    });

    it('leaves only the list when it is cleared', () => {
      assert.equal(after('Old words.\n\n- [ ] a\n', say('')), '- [ ] a\n');
    });

    it('can come with a change to the list', () => {
      const change = (task: Task) => addMiniTasks(tickMiniTask({ ...task, pickUp: 'New words.' }, 0, true), ['b']);
      assert.equal(after('Old words.\n\n+ [ ] a', change), 'New words.\n\n+ [x] a\n+ [ ] b');
    });

    it('that has a checkbox typed into it is written once, and not again at every save', () => {
      const task = makeTask({ pickUp: '- [ ] Call Sam', miniTasks: [open('a')] });
      const written = writeBody('- [ ] a', task);
      assert.equal(written, '- [ ] Call Sam\n\n- [ ] a');
      assert.equal(writeBody(written, task), written);
    });
  });

  it('writes nothing into a code block', () => {
    const existing = body('- [ ] a', '```', '- [ ] only code', '```');
    assert.equal(after(existing, (task) => addMiniTasks(task, ['b'])), body('- [ ] a', '- [ ] b', '```', '- [ ] only code', '```'));
  });

  it('leaves every line its own line break in a note that has both kinds', () => {
    const existing = 'Intro\r\n\n- [ ] a\n- [ ] b\r\nOutro\n';
    assert.equal(after(existing, (task) => tickMiniTask(task, 1, true)), existing.replace('[ ] b', '[x] b'));
    assert.equal(after(existing, (task) => moveMiniTask(task, 0, 1)), 'Intro\r\n\n- [ ] b\r\n- [ ] a\nOutro\n');
  });

  it('keeps Windows line breaks in a note that has them', () => {
    const existing = 'Intro\r\n\r\n- [ ] a\r\n- [ ] b\r\n';
    assert.equal(after(existing, (task) => tickMiniTask(task, 0, true)), 'Intro\r\n\r\n- [x] a\r\n- [ ] b\r\n');
    assert.equal(after(existing, (task) => addMiniTasks(task, ['c'])), 'Intro\r\n\r\n- [ ] a\r\n- [ ] b\r\n- [ ] c\r\n');
    assert.equal(after(existing, (task) => ({ ...task, pickUp: 'New' })), 'New\r\n\r\n- [ ] a\r\n- [ ] b\r\n');
  });
});
