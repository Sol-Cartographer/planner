import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { MiniTask } from '../../src/core/types.ts';
import { readBody } from '../../src/store/taskbody.ts';

const open = (text: string): MiniTask => ({ text, done: false });
const done = (text: string): MiniTask => ({ text, done: true });

/** A body from its lines. */
const body = (...lines: string[]) => lines.join('\n');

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
    it('go with it as they were typed, and are not in the free text', () => {
      const existing = body('Stopped here.', '', '- [ ] Call the bank', '\t- ask about the fee', '', '\t- and the card', '- [ ] Email Sam', '  Friday', '', 'Outro');
      assert.deepEqual(readBody(existing), {
        pickUp: body('Stopped here.', '', 'Outro'),
        miniTasks: [
          { ...open('Call the bank'), remarks: ['\t- ask about the fee', '', '\t- and the card'] },
          { ...open('Email Sam'), remarks: ['  Friday'] },
        ],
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

  it('leaves a checkbox in a code block in the text', () => {
    for (const code of ['```\n- [ ] a\n```', '~~~ts\n- [ ] a\n\n- [ ] b\n~~~', '  ```\n  - [ ] a\n  ```']) {
      assert.deepEqual(readBody(`${code}\n- [ ] c`), { pickUp: code.trim(), miniTasks: [open('c')] }, code);
    }
  });

  it('takes one behind a fence that is never closed, or that is closed further out', () => {
    for (const text of ['```\n- [ ] a', '  ```\n- [ ] a\n  ```']) assert.equal(readBody(text).miniTasks[0]?.text, 'a', text);
  });

  it('reads a note with Windows line breaks the same', () => {
    const existing = 'a\r\n\r\n- [ ] x\r\n  on x\r\n- [x] y\r\n\r\nb\r\n';
    assert.deepEqual(readBody(existing), { pickUp: 'a\n\nb', miniTasks: [{ ...open('x'), remarks: ['  on x'] }, done('y')] });
  });
});
