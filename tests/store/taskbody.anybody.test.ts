import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { renameMiniTask, tickMiniTask } from '../../src/core/minitasks.ts';
import type { MiniTask } from '../../src/core/types.ts';
import { readBody, writeBody } from '../../src/store/taskbody.ts';
import { makeTask } from '../helpers.ts';

const open = (text: string): MiniTask => ({ text, done: false });
const done = (text: string): MiniTask => ({ text, done: true });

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
  'Intro\r\n\n- [ ] a\n  on a\r\n* [x] b\r\n\nOutro\n',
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

/** The list with the remarks that the mini tasks with the same words have in the note. */
function withRemarksFrom(note: readonly MiniTask[], list: readonly MiniTask[]): MiniTask[] {
  return list.map((mini) => ({ ...note.find(({ text }) => text === mini.text), ...mini }));
}

describe('writeBody, for every body with every list and text', () => {
  it('gives the very same body back when nothing changed', () => {
    for (const existing of BODIES) assert.equal(writeBody(existing, readBody(existing)), existing);
  });

  it('reads back as exactly what was written, and has nothing left to change', () => {
    for (const existing of BODIES) {
      const now = readBody(existing);
      for (const miniTasks of LISTS) {
        for (const pickUp of [now.pickUp, ...TEXTS]) {
          for (const wanted of [{ pickUp, miniTasks }, { pickUp, miniTasks: withRemarksFrom(now.miniTasks, miniTasks) }]) {
            const written = writeBody(existing, wanted);
            assert.deepEqual(readBody(written), wanted);
            assert.equal(writeBody(written, wanted), written);
          }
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
      for (const list of LISTS) {
        const miniTasks = withRemarksFrom(now.miniTasks, list);
        for (const pickUp of [now.pickUp, ...TEXTS]) {
          const left = belongings(writeBody(existing, { pickUp, miniTasks })).remarks;
          for (const { text } of miniTasks) {
            if (isOnly(text, now.miniTasks) && isOnly(text, miniTasks)) assert.deepEqual(left.get(text), before.get(text));
          }
        }
      }
    }
  });

  it('reads as before when a mini task was taken off and put back', () => {
    for (const existing of BODIES) {
      const now = readBody(existing);
      for (const at of now.miniTasks.keys()) {
        const without = writeBody(existing, { ...now, miniTasks: now.miniTasks.filter((_, place) => place !== at) });
        assert.deepEqual(readBody(writeBody(without, now)), now);
      }
    }
  });

  it('touches one line for one change', () => {
    for (const existing of BODIES) {
      const task = makeTask(readBody(existing));
      const before = existing.split('\n');
      const changedLines = (written: string) => written.split('\n').filter((line, at) => line !== before[at]).length;
      for (const [place, mini] of task.miniTasks.entries()) {
        assert.equal(changedLines(writeBody(existing, tickMiniTask(task, place, !mini.done))), 1);
        assert.equal(changedLines(writeBody(existing, renameMiniTask(task, place, 'new'))), 1);
      }
    }
  });
});
