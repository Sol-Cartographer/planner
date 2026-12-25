import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { leaveWordsOut, lineParts, titleFromText } from '../../src/core/capture.ts';

describe('lineParts', () => {
  it('takes the marks off a line and leaves its words', () => {
    assert.deepEqual(lineParts('- buy milk'), { marker: '- ', ticked: null, words: 'buy milk' });
    assert.deepEqual(lineParts('2) buy milk'), { marker: '2) ', ticked: null, words: 'buy milk' });
    assert.deepEqual(lineParts('## Shopping'), { marker: '## ', ticked: null, words: 'Shopping' });
    assert.deepEqual(lineParts('buy milk'), { marker: '', ticked: null, words: 'buy milk' });
  });

  it('keeps the marker exactly as written, with its indentation and spaces', () => {
    assert.equal(lineParts('\t-  [ ]  buy  milk ').marker, '\t-  [ ]  ');
    assert.equal(lineParts('\t-  [ ]  buy  milk ').words, 'buy  milk');
  });

  it('reads any character but a space in a checkbox as ticked', () => {
    assert.equal(lineParts('- [ ] a').ticked, false);
    for (const mark of ['x', 'X', '-', '>', '?', '1', '✓', '🔥']) {
      assert.equal(lineParts(`- [${mark}] a`).ticked, true, `for [${mark}]`);
    }
  });

  it('sees a checkbox only where Markdown would', () => {
    for (const line of ['[ ] a', '-[ ] a', '- [] a', '- [ ]a', '- [ab] a', '- [[Rent]] a', '- [a](b) c', '# [ ] a']) {
      assert.equal(lineParts(line).ticked, null, `for ${line}`);
    }
  });

  it('finds no words behind a mark that stands alone', () => {
    for (const line of ['', '  ', '-', ' * ', '3.', '- [ ]', '- [x] ']) {
      assert.equal(lineParts(line).words, '', `for ${JSON.stringify(line)}`);
    }
  });
});

describe('titleFromText', () => {
  it('takes the first line that says something', () => {
    assert.equal(titleFromText('\n\n  Call the dentist\nmore detail'), 'Call the dentist');
  });

  it('drops a list marker, a checkbox or heading marks', () => {
    assert.equal(titleFromText('- Call the dentist'), 'Call the dentist');
    assert.equal(titleFromText('  * [ ] Call the dentist'), 'Call the dentist');
    assert.equal(titleFromText('3. [x] Call the dentist'), 'Call the dentist');
    assert.equal(titleFromText('## Call the dentist'), 'Call the dentist');
  });

  it('keeps a dash that is part of the sentence', () => {
    assert.equal(titleFromText('Call the dentist - again'), 'Call the dentist - again');
  });

  it('is null for blank text', () => {
    assert.equal(titleFromText('  \n - \n'), null);
  });

  it('passes over a bullet or checkbox that has nothing after it', () => {
    assert.equal(titleFromText('-\n- [ ]\n- [ ] Call the dentist'), 'Call the dentist');
    assert.equal(titleFromText('- [ ]'), null);
  });
});

describe('titles made of a thought', () => {
  const cases: [string, string[], boolean][] = [
    ['call mum!', ['Call mum'], false],
    ['buy milk, call Sam', ['Call Sam', 'Buy milk'], false],
    ['“vet” (urgent) - today', ['Urgent today: the vet'], false],
    ['call mum, his number is 555 0134', ['Call mum about his number'], true],
    ['cinema at 8', ['Go to the cinema'], true],
    ['learn C++', ['Learn C'], true],
    ['cal mum', ['Call mum'], true],
  ];
  for (const [thought, titles, isMissing] of cases) {
    it(`${isMissing ? 'leave words out of' : 'have every word of'} “${thought}”: ${titles.join(', ')}`, () => {
      assert.equal(leaveWordsOut(titles, thought), isMissing);
    });
  }
});
