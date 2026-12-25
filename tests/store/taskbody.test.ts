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
const done = (text: string): MiniTask => ({ text, done: true });

/** A body from its lines. */
const body = (...lines: string[]) => lines.join('\n');

/** The task a body belongs to, as it is when it has just been read. */
function taskOf(existing: string): Task {
  return makeTask(readBody(existing));
}

/** The body after a change to its task. */
function after(existing: string, change: (task: Task) => Task): string {
  return writeBody(existing, change(taskOf(existing)));
}

describe('readBody', () => {
  it('reads the checkboxes as mini tasks and everything else as the free text', () => {
    const existing = body('Stopped at page two.', '', '- [ ] Find the form', '- [x] Print it', '', 'Ask Sam about line 4.');
    assert.deepEqual(readBody(existing), {
      pickUp: body('Stopped at page two.', '', 'Ask Sam about line 4.'),
      miniTasks: [open('Find the form'), done('Print it')],
    });
  });

  it('reads nothing from an empty body', () => {
    assert.deepEqual(readBody(''), { pickUp: '', miniTasks: [] });
    assert.deepEqual(readBody('\n  \n'), { pickUp: '', miniTasks: [] });
  });

  it('takes a checkbox behind any bullet or number, however far in', () => {
    const lines = ['- [ ] a', '* [ ] a', '+ [ ] a', '1. [ ] a', '12) [ ] a', '  - [ ] a', '\t\t- [ ] a', '-  [ ]  a'];
    for (const line of lines) assert.deepEqual(readBody(line).miniTasks, [open('a')], `for ${JSON.stringify(line)}`);
  });

  it('reads any mark but a space as done, as themes have marks of their own', () => {
    for (const mark of ['x', 'X', '-', '>', '/']) assert.deepEqual(readBody(`- [${mark}] a`).miniTasks, [done('a')]);
  });

  it('leaves a checkbox without words, and what only looks like a checkbox, in the text', () => {
    for (const line of ['- [ ]', '- [x]', '[ ] a', '-[ ] a', '- [] a', '- [ ]a', '- [ab] a', '- [[Rent]] a', '> - [ ] a', '- a']) {
      assert.deepEqual(readBody(line), { pickUp: line, miniTasks: [] });
    }
  });

  it('spaces the words of a mini task singly', () => {
    assert.deepEqual(readBody('- [ ]   Find \t the  form  ').miniTasks, [open('Find the form')]);
  });

  it('closes the blank lines around taken-out checkboxes up to one', () => {
    assert.equal(readBody('a\n\n- [ ] x\n\nb').pickUp, 'a\n\nb');
    assert.equal(readBody('a\n\n\n- [ ] x\n\n- [ ] y\n\n\nb').pickUp, 'a\n\nb');
    assert.equal(readBody('a\n- [ ] x\nb').pickUp, 'a\nb');
  });

  it('leaves the blank lines the person put anywhere else', () => {
    assert.equal(readBody('a\n\n\nb\n\n- [ ] x\n\nc').pickUp, 'a\n\n\nb\n\nc');
  });

  describe('the remarks written under a mini task', () => {
    it('are in the note and not in the free text', () => {
      const existing = body('Stopped here.', '', '- [ ] Call the bank', '\t- ask about the fee', '', '\t- and the card', '- [ ] Email Sam', '  Friday', '', 'Outro');
      assert.deepEqual(readBody(existing), {
        pickUp: body('Stopped here.', '', 'Outro'),
        miniTasks: [open('Call the bank'), open('Email Sam')],
      });
    });

    it('end at the first line that is not indented further than the mini task', () => {
      assert.equal(readBody('- [ ] a\n  remark\nText\n  indented under the text').pickUp, 'Text\n  indented under the text');
      assert.equal(readBody('  - [ ] a\n    remark\n  as far in').pickUp, 'as far in');
    });

    it('can go on after mini tasks that are nested in it', () => {
      assert.equal(readBody('- [ ] a\n\t- [ ] b\n\t- on a, as far in as b\nText').pickUp, 'Text');
      assert.equal(readBody('- [ ] a\n\t- [ ] b\n\t\t- [ ] c\n\t- on a, as far in as b\nText').pickUp, 'Text');
    });

    it('are known by how far in they stand, whether by tabs or by spaces', () => {
      assert.equal(readBody('    - [ ] a\n\t\t- remark').pickUp, '');
      assert.equal(readBody('\t- [ ] a\n    - no remark').pickUp, '- no remark');
    });
  });

  it('reads a note with Windows line breaks the same', () => {
    assert.deepEqual(readBody('a\r\n\r\n- [ ] x\r\n- [x] y\r\n\r\nb\r\n'), { pickUp: 'a\n\nb', miniTasks: [open('x'), done('y')] });
  });
});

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

  describe('the remarks written under a mini task', () => {
    const existing = body('Intro', '', '- [ ] Call the bank', '\t- ask about the fee', '- [ ] Email Sam', '\t- mention Friday', '', 'Outro');

    it('stay where they are when it is ticked or renamed', () => {
      assert.equal(after(existing, (task) => tickMiniTask(task, 0, true)), existing.replace('- [ ] Call', '- [x] Call'));
      assert.equal(after(existing, (task) => renameMiniTask(task, 1, 'Write to Sam')), existing.replace('Email Sam', 'Write to Sam'));
    });

    it('stay above a new mini task that comes after it', () => {
      assert.equal(after(existing, (task) => addMiniTasks(task, ['Pay'])), existing.replace('Friday\n', 'Friday\n- [ ] Pay\n'));
    });

    it('go where it goes', () => {
      const moved = body('Intro', '', '- [ ] Email Sam', '\t- mention Friday', '- [ ] Call the bank', '\t- ask about the fee', '', 'Outro');
      assert.equal(after(existing, (task) => moveMiniTask(task, 0, 1)), moved);
      assert.equal(after(moved, (task) => moveMiniTask(task, 0, 1)), existing);
    });

    it('go with the blank lines between them', () => {
      const spaced = body('- [ ] a', '', '  one', '', '', '  two', '- [ ] b', 'Outro');
      assert.equal(after(spaced, (task) => moveMiniTask(task, 0, 1)), body('- [ ] b', '- [ ] a', '', '  one', '', '', '  two', 'Outro'));
      assert.equal(after(spaced, (task) => ({ ...task, pickUp: 'New.' })), body('New.', '', '- [ ] a', '', '  one', '', '', '  two', '- [ ] b'));
    });

    it('stay with it under a new pick-up line', () => {
      assert.equal(
        after(existing, (task) => ({ ...task, pickUp: 'New line.' })),
        body('New line.', '', '- [ ] Call the bank', '\t- ask about the fee', '- [ ] Email Sam', '\t- mention Friday'),
      );
    });

    it('go with it when it is taken off the list, and only then', () => {
      assert.equal(after(existing, (task) => removeMiniTask(task, 0)), body('Intro', '', '- [ ] Email Sam', '\t- mention Friday', '', 'Outro'));
      assert.equal(after('Intro\n\n- [ ] a\n  one\n\n  two\n\nOutro', (task) => removeMiniTask(task, 0)), 'Intro\n\nOutro');
    });

    describe('after a mini task that is nested in it', () => {
      const trip = ['- [ ] Plan the trip', '\t- [ ] Book flights', '\t- ask Sam about dates', '\t- [ ] Book a room'];
      const nested = body(...trip, '- [ ] Pack', '\t- the charger', 'Outro');

      it('stay where they are as long as they are still under it', () => {
        assert.equal(after(nested, (task) => tickMiniTask(task, 1, true)), nested.replace('[ ] Book flights', '[x] Book flights'));
        assert.equal(after(nested, (task) => removeMiniTask(task, 1)), nested.replace('\t- [ ] Book flights\n', ''));
        assert.equal(after(nested, (task) => addMiniTasks(task, ['Pay'])), nested.replace('Outro', '- [ ] Pay\nOutro'));
        assert.equal(
          after(nested, (task) => moveMiniTask(task, 3, -1)),
          body(...trip.slice(0, 3), '- [ ] Pack', '\t- the charger', '\t- [ ] Book a room', 'Outro'),
        );
      });

      it('are gathered right below it when they would end up under another', () => {
        assert.equal(
          after(nested, (task) => moveMiniTask(moveMiniTask(task, 3, -1), 2, -1)),
          body('- [ ] Plan the trip', '\t- ask Sam about dates', '- [ ] Pack', '\t- the charger', '\t- [ ] Book flights', '\t- [ ] Book a room', 'Outro'),
        );
      });

      it('go with it too when it is taken off the list', () => {
        assert.equal(
          after(nested, (task) => removeMiniTask(task, 0)),
          body('\t- [ ] Book flights', '\t- [ ] Book a room', '- [ ] Pack', '\t- the charger', 'Outro'),
        );
      });
    });

    it('are told apart by the tick when two mini tasks have the same words', () => {
      const same = body('- [x] Call Sam', '  left a message', '- [ ] Call Sam', '  try the office');
      assert.equal(after(same, (task) => removeMiniTask(task, 0)), body('- [ ] Call Sam', '  try the office'));
      assert.equal(after(same, (task) => removeMiniTask(task, 1)), body('- [x] Call Sam', '  left a message'));
      assert.equal(after(same, (task) => moveMiniTask(task, 0, 1)), body('- [ ] Call Sam', '  try the office', '- [x] Call Sam', '  left a message'));
    });

    it('all stay when nothing tells two neighbours apart and one of them goes', () => {
      const twins = body('- [ ] Call Sam', '  left a message', '- [ ] Call Sam', '  try the office', '- [ ] Pay');
      const left = body('- [ ] Call Sam', '  left a message', '  try the office', '- [ ] Pay');
      assert.equal(after(twins, (task) => removeMiniTask(task, 0)), left);
      assert.equal(after(twins, (task) => removeMiniTask(task, 1)), left);
    });

    it('are each kept once when two of three such neighbours stay', () => {
      const three = body('- [ ] Read', '  page 1', '- [ ] Read', '  page 2', '- [ ] Read', '  page 3');
      assert.equal(after(three, (task) => removeMiniTask(task, 1)), body('- [ ] Read', '  page 1', '- [ ] Read', '  page 2', '  page 3'));
    });

    it('all stay under the one further out when such neighbours are not as far in', () => {
      const twins = body('\t- [ ] Call Sam', '\t\tleft a message', '- [ ] Call Sam', '  try the office', '- [ ] Pay');
      const left = body('- [ ] Call Sam', '  try the office', '\t\tleft a message', '- [ ] Pay');
      assert.equal(after(twins, (task) => removeMiniTask(task, 0)), left);
      assert.equal(after(twins, (task) => removeMiniTask(task, 1)), left);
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

  it('keeps Windows line breaks in a note that has them', () => {
    const existing = 'Intro\r\n\r\n- [ ] a\r\n- [ ] b\r\n';
    assert.equal(after(existing, (task) => tickMiniTask(task, 0, true)), 'Intro\r\n\r\n- [x] a\r\n- [ ] b\r\n');
    assert.equal(after(existing, (task) => addMiniTasks(task, ['c'])), 'Intro\r\n\r\n- [ ] a\r\n- [ ] b\r\n- [ ] c\r\n');
    assert.equal(after(existing, (task) => ({ ...task, pickUp: 'New' })), 'New\r\n\r\n- [ ] a\r\n- [ ] b\r\n');
  });
});

// Every body below is met with every list and every text, so that changes nobody thought of together are tried too.
const BODIES = [
  '',
  '\n',
  'Only text.',
  '\nText\n\n\nwith a gap.\n\n',
  '- [ ] a',
  '\n- [ ] a\n- [x] b\n- [ ] c\n',
  '\nIntro\n\n- [ ] a\n- [ ] b\n\nOutro\n',
  'Intro\n- [ ] a\nBetween\n- [-] b\n\n\n- [ ] c\nOutro',
  '- [ ] a\n\n- [ ] b\n\n\n\nText\n\n- [ ] c',
  '- [ ] a\n- [x] a\nBetween\n- [ ] b\n* [ ] a\n',
  '- [ ] a\n  on a\n- [ ] b\n\n\t- on b\n\n\nText',
  '- [ ] a\n\t- [ ] b\n\t\t- on b\n\t- [x] c\nText',
  'Intro\n- [ ] a\n\ton a\n\t- [ ] b\n\t- on a too\n\n\tand still\n- [ ] c\n  on c\nText\n  indented',
  '    - [ ] a\n  Text further in\n- [ ] b\n      on b\n   on b too\n\n* [x] c\n  on c\n\nText\n',
  '\t- [ ] a\n- [ ] a\n  on the second a\nText\n\n- [ ] b',
  '1. [ ] a\n2. [ ]  b\n10) [X] c\n',
  '- [ ] - a\n- [ ] 1. b\n- [ ]\n- [] c\n> - [ ] c',
  '## Steps\r\n- [ ] a\r\n- [ ] c\r\n\r\n## Notes\r\n  text\r\n',
];

const LISTS: MiniTask[][] = [
  [],
  [open('a')],
  [done('a')],
  [open('b')],
  [open('new')],
  [open('a'), open('b')],
  [open('b'), open('a')],
  [done('b'), done('a')],
  [open('a'), open('a')],
  [open('a'), done('a')],
  [open('new'), open('a')],
  [open('a'), done('new')],
  [open('a'), open('b'), open('c')],
  [open('c'), done('b'), open('a')],
  [open('b'), open('c'), open('a')],
  [open('a'), open('new'), open('c')],
  [open('a'), done('a'), open('b'), open('a')],
  [open('a'), open('a'), open('a'), open('a')],
  [open('new'), open('a'), open('newer'), open('b'), done('newest')],
  [open('- a'), done('1. b'), open('[x] c')],
];

const TEXTS = ['', 'New text.', 'Two\nlines.', 'A gap\n\n\nof two.', '- [ ]\n  - a list\n- [] c'];

/**
 * Whose the lines of a body are: the remarks of each mini task, by its words, and the rest.
 * A line is a remark on the nearest mini task above it that it and every line between them is
 * indented further than. Written out here from that sentence, not from the code under test.
 */
function belongings(text: string): { remarks: Map<string, string[]>; rest: string[] } {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '');
  const depth = (line: string) => line.replaceAll('\t', '    ').search(/\S/);
  const wordsOf = (line: string) => readBody(line).miniTasks[0]?.text;
  const remarks = new Map<string, string[]>();
  const rest: string[] = [];
  for (const [at, line] of lines.entries()) {
    const words = wordsOf(line);
    if (words !== undefined) {
      remarks.set(words, []);
      continue;
    }
    const around = lines.slice(0, at).filter((above, place) => {
      const between = lines.slice(place + 1, at + 1);
      return wordsOf(above) !== undefined && between.every((below) => depth(below) > depth(above));
    });
    const owner = wordsOf(around.at(-1) ?? '');
    const theirs = owner === undefined ? rest : remarks.get(owner);
    theirs?.push(line);
  }
  return { remarks, rest };
}

/** Whether these words are those of one mini task and no more. */
function isOnly(words: string, list: readonly MiniTask[]): boolean {
  return list.filter((mini) => mini.text === words).length === 1;
}

describe('writeBody, for every body with every list and text', () => {
  it('gives the very same body back when nothing changed, down to line breaks of two kinds', () => {
    for (const existing of [...BODIES, 'Intro\r\n\n- [ ] a\n  on a\r\nOutro\n']) {
      assert.equal(writeBody(existing, readBody(existing)), existing);
    }
  });

  it('reads back as exactly what was written, and has nothing left to change', () => {
    for (const existing of BODIES) {
      for (const miniTasks of LISTS) {
        for (const pickUp of [readBody(existing).pickUp, ...TEXTS]) {
          const written = writeBody(existing, { pickUp, miniTasks });
          assert.deepEqual(readBody(written), { pickUp, miniTasks });
          assert.equal(writeBody(written, { pickUp, miniTasks }), written);
        }
      }
    }
  });

  it('leaves every line of the free text as it was while the text is the same', () => {
    for (const existing of BODIES) {
      const { pickUp } = readBody(existing);
      for (const miniTasks of LISTS) {
        assert.deepEqual(belongings(writeBody(existing, { pickUp, miniTasks })).rest, belongings(existing).rest);
      }
    }
  });

  it('leaves under every mini task that stays its own remarks, all of them and no others', () => {
    for (const existing of BODIES) {
      const now = readBody(existing);
      const before = belongings(existing).remarks;
      for (const miniTasks of LISTS) {
        for (const pickUp of [now.pickUp, ...TEXTS]) {
          const left = belongings(writeBody(existing, { pickUp, miniTasks })).remarks;
          for (const { text } of miniTasks) {
            if (isOnly(text, now.miniTasks) && isOnly(text, miniTasks)) assert.deepEqual(left.get(text), before.get(text));
          }
        }
      }
    }
  });

  it('touches one line for one change', () => {
    for (const existing of BODIES) {
      const task = taskOf(existing);
      const before = existing.split('\n');
      const changedLines = (written: string) => written.split('\n').filter((line, at) => line !== before[at]).length;
      for (const [place, mini] of task.miniTasks.entries()) {
        assert.equal(changedLines(writeBody(existing, tickMiniTask(task, place, !mini.done))), 1);
        assert.equal(changedLines(writeBody(existing, renameMiniTask(task, place, 'new'))), 1);
      }
    }
  });
});
