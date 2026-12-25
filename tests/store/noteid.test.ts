import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { noteIdForTitle } from '../../src/store/tasknote.ts';

const NO_IDS: ReadonlySet<string> = new Set();

describe('noteIdForTitle', () => {
  it('keeps a plain title as it is', () => {
    assert.equal(noteIdForTitle('Reply to the landlord', NO_IDS), 'Reply to the landlord');
  });

  it('removes the characters a note name cannot hold', () => {
    assert.equal(noteIdForTitle('a\\b/c:d*e?f"g<h>i|j#k^l[m]n', NO_IDS), 'abcdefghijklmn');
    assert.equal(noteIdForTitle('Pay rent: 1/2 [urgent]?', NO_IDS), 'Pay rent 12 urgent');
  });

  it('collapses whitespace and trims', () => {
    assert.equal(noteIdForTitle('  Call \t the\n bank  ', NO_IDS), 'Call the bank');
    assert.equal(noteIdForTitle('Pay # the bill', NO_IDS), 'Pay the bill');
  });

  it('drops leading dots, which would hide the note', () => {
    assert.equal(noteIdForTitle('...finish the report', NO_IDS), 'finish the report');
  });

  it('caps the name at 80 characters without a trailing space', () => {
    assert.equal(noteIdForTitle('x'.repeat(200), NO_IDS), 'x'.repeat(80));
    assert.equal(noteIdForTitle(`${'x'.repeat(79)} and more`, NO_IDS), 'x'.repeat(79));
  });

  it('falls back to "Task" when nothing usable is left', () => {
    assert.equal(noteIdForTitle('', NO_IDS), 'Task');
    assert.equal(noteIdForTitle('   ', NO_IDS), 'Task');
    assert.equal(noteIdForTitle('??? ///', NO_IDS), 'Task');
  });

  it('adds a number when the name is taken', () => {
    assert.equal(noteIdForTitle('Call Sam', new Set(['Call Sam'])), 'Call Sam 2');
    assert.equal(noteIdForTitle('Call Sam', new Set(['Call Sam', 'Call Sam 2'])), 'Call Sam 3');
  });

  it('uses the first free number', () => {
    assert.equal(noteIdForTitle('Call Sam', new Set(['Call Sam', 'Call Sam 3'])), 'Call Sam 2');
  });

  it('numbers the fallback name too', () => {
    assert.equal(noteIdForTitle('', new Set(['Task'])), 'Task 2');
  });

  it('writes accents as Obsidian does in file names, so that the id is the name the note gets', () => {
    assert.equal(noteIdForTitle('Cafe\u0301', NO_IDS), 'Caf\u00e9');
    assert.equal(noteIdForTitle('Cafe\u0301', new Set(['Caf\u00e9'])), 'Caf\u00e9 2');
  });

  it('treats names that differ only in case as the same file', () => {
    assert.equal(noteIdForTitle('call sam', new Set(['Call Sam'])), 'call sam 2');
  });

  it('checks the name after cleaning, not the raw title', () => {
    assert.equal(noteIdForTitle('Call: Sam', new Set(['Call Sam'])), 'Call Sam 2');
  });
});
