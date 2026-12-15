import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_MINUTES, DEFAULT_STEP } from '../../src/core/tasks.ts';
import type { Task } from '../../src/core/types.ts';
import { noteIdForTitle, noteToTask, taskToNote } from '../../src/store/tasknote.ts';
import { TODAY, makeTask } from '../helpers.ts';

const NO_IDS: ReadonlySet<string> = new Set();

const FULL_TASK: Task = makeTask({
  id: 'File the taxes',
  title: 'File the taxes',
  why: 'The refund pays the rent.',
  step: 'Find last year’s return.',
  minutes: 120,
  due: '2026-12-22',
  reviewOn: '2026-12-18',
  waitingOn: 'Sam',
  created: '2026-12-01',
  done: '2026-12-14',
  deferrals: 3,
  lastDeferred: '2026-12-12',
  flaggedDread: true,
  expected: 9,
  felt: 4,
  starts: 2,
  lastStarted: '2026-12-13',
  pickUp: 'Stopped at the rental income page.',
  source: 'Projects/Taxes',
});

describe('taskToNote', () => {
  it('writes readable keys in a fixed order', () => {
    assert.deepEqual(Object.keys(taskToNote(FULL_TASK).frontmatter), [
      'title',
      'why',
      'step',
      'minutes',
      'due',
      'review-on',
      'waiting-on',
      'created',
      'done',
      'deferrals',
      'last-deferred',
      'dread',
      'expected',
      'felt',
      'starts',
      'last-started',
      'source',
    ]);
  });

  it('writes every field under its key and the pick-up note as the body', () => {
    assert.deepEqual(taskToNote(FULL_TASK), {
      frontmatter: {
        title: 'File the taxes',
        why: 'The refund pays the rent.',
        step: 'Find last year’s return.',
        minutes: 120,
        due: '2026-12-22',
        'review-on': '2026-12-18',
        'waiting-on': 'Sam',
        created: '2026-12-01',
        done: '2026-12-14',
        deferrals: 3,
        'last-deferred': '2026-12-12',
        dread: true,
        expected: 9,
        felt: 4,
        starts: 2,
        'last-started': '2026-12-13',
        source: '[[Projects/Taxes]]',
      },
      body: 'Stopped at the rental income page.',
    });
  });

  it('keeps the key of an empty field, so the note shows what can be filled in', () => {
    const { frontmatter } = taskToNote(makeTask());
    assert.equal(frontmatter['due'], null);
    assert.equal(Object.keys(frontmatter).length, 17);
  });
});

describe('noteToTask', () => {
  it('reads back exactly what taskToNote wrote', () => {
    const { frontmatter, body } = taskToNote(FULL_TASK);
    assert.deepEqual(noteToTask(FULL_TASK.id, frontmatter, body, TODAY), FULL_TASK);

    const plain = makeTask();
    const plainNote = taskToNote(plain);
    assert.deepEqual(noteToTask(plain.id, plainNote.frontmatter, plainNote.body, TODAY), plain);
  });

  it('makes a whole task from a note without frontmatter', () => {
    assert.deepEqual(noteToTask('Call the bank', null, '', TODAY), {
      id: 'Call the bank',
      title: 'Call the bank',
      why: '',
      step: DEFAULT_STEP,
      minutes: DEFAULT_MINUTES,
      due: null,
      reviewOn: null,
      waitingOn: null,
      created: TODAY,
      done: null,
      deferrals: 0,
      lastDeferred: null,
      flaggedDread: false,
      expected: null,
      felt: null,
      starts: 0,
      lastStarted: null,
      pickUp: '',
      source: null,
    });
  });

  it('gives the same result for empty frontmatter', () => {
    assert.deepEqual(noteToTask('A', {}, '', TODAY), noteToTask('A', null, '', TODAY));
  });

  it('falls back to defaults for fields of the wrong type and keeps the rest', () => {
    const task = noteToTask(
      'Call the bank',
      {
        title: 42,
        why: ['a', 'list'],
        step: false,
        minutes: 'half an hour',
        due: 'next Friday',
        'review-on': 20261218,
        'waiting-on': 7,
        created: 'a while ago',
        done: true,
        deferrals: 'twice',
        'last-deferred': {},
        dread: 'yes',
        expected: 'bad',
        felt: null,
        starts: null,
        'last-started': '2026-12-13',
      },
      'Left off at step two.',
      TODAY,
    );
    assert.deepEqual(task, {
      id: 'Call the bank',
      title: 'Call the bank',
      why: '',
      step: DEFAULT_STEP,
      minutes: DEFAULT_MINUTES,
      due: null,
      reviewOn: null,
      waitingOn: null,
      created: TODAY,
      done: null,
      deferrals: 0,
      lastDeferred: null,
      flaggedDread: false,
      expected: null,
      felt: null,
      starts: 0,
      lastStarted: '2026-12-13',
      pickUp: 'Left off at step two.',
      source: null,
    });
  });

  it('treats blank text as missing', () => {
    const task = noteToTask('A', { title: '  ', step: '', 'waiting-on': ' ' }, '', TODAY);
    assert.equal(task.title, 'A');
    assert.equal(task.step, DEFAULT_STEP);
    assert.equal(task.waitingOn, null);
  });

  it('trims text and the body', () => {
    const task = noteToTask('A', { title: ' Call Sam ', why: ' He asked. ' }, '\nPage two.\n\n', TODAY);
    assert.equal(task.title, 'Call Sam');
    assert.equal(task.why, 'He asked.');
    assert.equal(task.pickUp, 'Page two.');
  });

  it('accepts a day that a YAML parser turned into a Date', () => {
    const yamlDate = new Date(Date.UTC(2026, 11, 22));
    const task = noteToTask('A', { due: yamlDate, created: yamlDate, done: yamlDate }, '', TODAY);
    assert.equal(task.due, '2026-12-22');
    assert.equal(task.created, '2026-12-22');
    assert.equal(task.done, '2026-12-22');
  });

  it('ignores a Date that holds no date', () => {
    assert.equal(noteToTask('A', { due: new Date('not a date') }, '', TODAY).due, null);
  });

  it('accepts a day typed without leading zeros and refuses one that does not exist', () => {
    assert.equal(noteToTask('A', { due: '2027-1-5' }, '', TODAY).due, '2027-01-05');
    assert.equal(noteToTask('A', { due: '2026-02-30' }, '', TODAY).due, null);
  });

  it('brings hand-edited numbers back into range', () => {
    const task = noteToTask(
      'A',
      { minutes: 100000, expected: 15, felt: 0, deferrals: -2, starts: 2.6 },
      '',
      TODAY,
    );
    assert.equal(task.minutes, 480);
    assert.equal(task.expected, 10);
    assert.equal(task.felt, 1);
    assert.equal(task.deferrals, 0);
    assert.equal(task.starts, 3);
  });

  it('reads dread only from a real true', () => {
    assert.equal(noteToTask('A', { dread: true }, '', TODAY).flaggedDread, true);
    assert.equal(noteToTask('A', { dread: 1 }, '', TODAY).flaggedDread, false);
  });
});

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

  it('treats names that differ only in case as the same file', () => {
    assert.equal(noteIdForTitle('call sam', new Set(['Call Sam'])), 'call sam 2');
  });

  it('checks the name after cleaning, not the raw title', () => {
    assert.equal(noteIdForTitle('Call: Sam', new Set(['Call Sam'])), 'Call Sam 2');
  });
});
