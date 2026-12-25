import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { readNote, withBody, withFields } from '../../src/store/frontmatter.ts';
import { CannotChange } from '../../src/store/store.ts';
import type { Fields } from '../../src/store/frontmatter.ts';

/** A note with these lines as its properties, and a text under them. */
const note = (...lines: string[]) => `---\n${lines.map((line) => `${line}\n`).join('')}---\nText\n`;

describe('readNote', () => {
  it('gives the properties, and the text under them as it is', () => {
    assert.deepEqual(readNote('---\ntitle: Call mum\ndue: 2026-12-24 # soon\n---\n\nText\n---\n'), {
      fields: { title: 'Call mum', due: '2026-12-24' },
      body: '\nText\n---\n',
    });
  });

  it('finds a block wherever Obsidian does', () => {
    const texts = ['---\na: 1\n---\nText', '---\r\na: 1\r\n---\r\nText', '---\na: 1\n--- \t\nText', '\uFEFF---\na: 1\n---\nText'];
    for (const text of texts) assert.deepEqual(readNote(text), { fields: { a: 1 }, body: 'Text' }, JSON.stringify(text));
    assert.deepEqual(readNote('---\na: 1\n---'), { fields: { a: 1 }, body: '' });
  });

  it('finds none where Obsidian finds none', () => {
    const texts = ['', 'Text', '---', '---\na: 1\n', '--- \na: 1\n---\n', '\n---\na: 1\n---\n', '----\na: 1\n----\n', '---\na: 1\n ---\n'];
    for (const text of texts) assert.deepEqual(readNote(text), { fields: {}, body: text }, JSON.stringify(text));
  });

  it('reads lists, maps, long texts and quoted names, as YAML has them', () => {
    const text = note('tags:', '- a', '- b', 'more: [c, d]', 'map:', '  due: x', 'why: >-', '  over', '  lines', '"done": true', 'due:');
    assert.deepEqual(readNote(text).fields, { tags: ['a', 'b'], more: ['c', 'd'], map: { due: 'x' }, why: 'over lines', done: true, due: null });
  });

  it('takes the last of a name that is there twice', () => {
    assert.deepEqual(readNote(note('due: 2026-12-24', 'due: 2026-12-30')).fields, { due: '2026-12-30' });
  });

  it('has no properties in a block that is only words or a list', () => {
    for (const line of ['only words', '- a']) assert.deepEqual(readNote(note(line)).fields, {}, line);
  });

  describe('when a slip makes the block unreadable', () => {
    const slips: Array<[string, unknown]> = [
      ['title: Call: mum', 'Call: mum'],
      ["'title': Call: mum", 'Call: mum'],
      ['title: "Call mum', '"Call mum'],
      ['title: "Call" mum', '"Call" mum'],
      ['title: [home] Call mum', '[home] Call mum'],
      ['title: *Call* mum', '*Call* mum'],
      ['title: @mum', '@mum'],
      ['title: - Call mum', '- Call mum'],
      ['title:Call mum', 'Call mum'],
      ['title: Call: mum\n  and dad', 'Call: mum\n  and dad'],
      ['title: Call: mum\n# about the car\n', 'Call: mum'],
    ];

    it('gives the words as they were typed, and every other property as ever', () => {
      for (const [slip, words] of slips) {
        const { fields } = readNote(note('created: 2026-12-01', slip, 'tags:', '# mine', '- a', 'minutes: 30'));
        assert.deepEqual(fields, { created: '2026-12-01', title: words, tags: ['a'], minutes: 30 }, slip);
      }
    });

    it('passes over a line that is no property', () => {
      const { fields } = readNote(note('Some words', 'title: Call mum', 'more words', '  and more', 'minutes: 30'));
      assert.deepEqual(fields, { title: 'Call mum', minutes: 30 });
    });
  });
});

describe('withFields', () => {
  const soon = { due: '2026-12-30' };

  const CASES: Array<[string, string, Fields, string]> = [
    ['rewrites only the value', 'due:   2026-12-24', soon, 'due: 2026-12-30'],
    ['fills in a value that was empty', 'due:', soon, 'due: 2026-12-30'],
    ['empties a value, and never writes null', 'due: 2026-12-24', { due: null }, 'due:'],
    ['leaves a comment behind the value', 'due: 2026-12-24 # after work', soon, 'due: 2026-12-30 # after work'],
    ['leaves a comment where no value was', 'due: # after work', soon, 'due: 2026-12-30 # after work'],
    ['leaves a comment in front of the value', 'why: # truly\n  over\n  lines', { why: 'New' }, 'why: New # truly'],
    ['leaves a comment further in', 'due:\n  # after work', soon, 'due: 2026-12-30\n  # after work'],
    ['rewrites all lines of a long text, and not what follows it', 'why: >-\n  over\n\n  lines\n\n# mine', { why: 'New' }, 'why: New\n\n# mine'],
    ['rewrites all lines of a list', 'why:\n- a # b\n- c', { why: 'New' }, 'why: New'],
    ['leaves a name in quotes as it is', '"due" : 2026-12-24', soon, '"due" : 2026-12-30'],
    ['finds a value below its name', '? due\n: 2026-12-24', soon, '? due\n: 2026-12-30'],
    ['rewrites the one that counts of two', 'due: 2026-12-24\ndue: 2026-12-25', soon, 'due: 2026-12-24\ndue: 2026-12-30'],
    ['rewrites a value with a slip in it', 'title: Call: mum', { title: 'Call: dad' }, 'title: "Call: dad"'],
    ['rewrites a value beside a slip', 'title: Call: mum\ndue: 2026-12-24', soon, 'title: Call: mum\ndue: 2026-12-30'],
    ['finds a value without a space before it', 'title: "x\ndue:2026-12-24', soon, 'title: "x\ndue: 2026-12-30'],
    ['rewrites two values at once, whatever their order', 'a: 1\nb: 2\nc: 3', { c: 30, a: 10 }, 'a: 10\nb: 2\nc: 30'],
    ['leaves a value that says the same already', "due:   '2026-12-30'", soon, "due:   '2026-12-30'"],
    ['adds a new property at the end', 'tags:\n- a\n\n# mine', soon, 'tags:\n- a\n\n# mine\ndue: 2026-12-30'],
    ['adds one as far in as the others', '  tags:\n  - a', soon, '  tags:\n  - a\n  due: 2026-12-30'],
    ['adds one under words that are no property', 'only words', soon, 'only words\ndue: 2026-12-30'],
  ];

  for (const [what, before, changes, after] of CASES) {
    it(what, () => {
      assert.equal(withFields(note(before), changes), note(after));
    });
  }

  it('leaves what is not about it as it is, however it is written', () => {
    const theirs = ['tags:', '- a', '-   b', 'list:', '    - c', 'line: [d,  e]', '', 'map:', '  due: 2026-01-01 # not this one', '# mine', "quoted: 'f'", 'long: >-', '  over', '  lines'];
    const after = withFields(note(...theirs, 'due: 2026-12-24', ...theirs), soon);
    assert.equal(after, note(...theirs, 'due: 2026-12-30', ...theirs));
  });

  it('keeps Windows line breaks, and a missing last one', () => {
    assert.equal(withFields('---\r\ndue: 2026-12-24\r\n---', { ...soon, done: null }), '---\r\ndue: 2026-12-30\r\ndone:\r\n---');
  });

  it('puts a block in front of a note that has none', () => {
    assert.equal(withFields('', soon), '---\ndue: 2026-12-30\n---\n');
    assert.equal(withFields('---\nText', soon), '---\ndue: 2026-12-30\n---\n---\nText');
    assert.equal(withFields('\uFEFFText\r\n', soon), '\uFEFF---\r\ndue: 2026-12-30\r\n---\r\nText\r\n');
  });

  it('writes any words on one line, so that they read back as they are', () => {
    const words = ['Call: mum', '#1 # mine', '"Call" mum', "'s", '[[Taxes]]', '- a', '@mum', '*soon*', '42', 'true', 'null', '~', '🎉 party', ' x ', 'a\nb', 'a\r\n\nb', '---', 'a long story '.repeat(20).trim()];
    for (const title of words) {
      const text = withFields(note('title: old'), { title });
      assert.equal(readNote(text).fields['title'], title);
      assert.equal(text.split('\n').length, note('title: old').split('\n').length, JSON.stringify(title));
    }
  });

  it('refuses a block it cannot change one value at a time', () => {
    const blocks = ['{ title: Call mum }', 'title: x\n...', '? due\ntitle: x', 'due: &day 2026-12-24\nother: *day'];
    for (const block of blocks) assert.throws(() => withFields(note(block), soon), CannotChange, block);
  });
});

describe('withBody', () => {
  it('changes the text under the properties and nothing above it', () => {
    assert.equal(withBody('\uFEFF---\r\na:  1\r\n---\r\nOld', 'New'), '\uFEFF---\r\na:  1\r\n---\r\nNew');
    assert.equal(withBody('Old', 'New'), 'New');
  });
});
