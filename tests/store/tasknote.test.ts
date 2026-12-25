import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_STEP } from '../../src/core/tasks.ts';
import type { Task } from '../../src/core/types.ts';
import { noteToTask, taskToNote } from '../../src/store/tasknote.ts';
import { TODAY, makeTask } from '../helpers.ts';

const FULL_TASK: Task = makeTask({
  id: 'File the taxes',
  title: 'File the taxes',
  why: 'The refund pays the rent.',
  step: 'Find last year’s return.',
  minutes: 120,
  urgency: 8,
  miniTasks: [
    { text: 'Find last year’s return', done: true },
    { text: 'Enter the rent', done: false },
  ],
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
      'urgency',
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

  it('writes every field under its key, and the pick-up note and the mini tasks as the body', () => {
    assert.deepEqual(taskToNote(FULL_TASK), {
      frontmatter: {
        title: 'File the taxes',
        why: 'The refund pays the rent.',
        step: 'Find last year’s return.',
        minutes: 120,
        urgency: 8,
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
      body: 'Stopped at the rental income page.\n\n- [x] Find last year’s return\n- [ ] Enter the rent',
    });
  });

  it('writes a body with only what there is', () => {
    assert.equal(taskToNote(makeTask()).body, '');
    assert.equal(taskToNote(makeTask({ pickUp: 'Page two.' })).body, 'Page two.');
    assert.equal(taskToNote(makeTask({ miniTasks: [{ text: 'Page two', done: false }] })).body, '- [ ] Page two');
  });

  it('keeps the key of an empty field, so the note shows what can be filled in', () => {
    const { frontmatter } = taskToNote(makeTask({ why: '', minutes: null }));
    assert.equal(frontmatter['why'], null);
    assert.equal(frontmatter['due'], null);
    assert.equal(frontmatter['minutes'], null);
    assert.equal(frontmatter['urgency'], null);
    assert.equal(Object.keys(frontmatter).length, 18);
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
      minutes: null,
      urgency: null,
      miniTasks: [],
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
        urgency: 'very',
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
      minutes: null,
      urgency: null,
      miniTasks: [],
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

  it('reads the checkboxes in the body as mini tasks and leaves them out of the pick-up note', () => {
    const task = noteToTask('A', null, '\nPage two.\n\n- [x] Page one\n- [ ] Page two\n', TODAY);
    assert.equal(task.pickUp, 'Page two.');
    assert.deepEqual(task.miniTasks, [
      { text: 'Page one', done: true },
      { text: 'Page two', done: false },
    ]);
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
      { minutes: 100000, urgency: 12, expected: 15, felt: 0, deferrals: -2, starts: 2.6 },
      '',
      TODAY,
    );
    assert.equal(task.minutes, 480);
    assert.equal(task.urgency, 10);
    assert.equal(task.expected, 10);
    assert.equal(task.felt, 1);
    assert.equal(task.deferrals, 0);
    assert.equal(task.starts, 3);
  });

  it('reads a number that was saved as text, in every property that holds one', () => {
    const numbers = { minutes: '30', urgency: ' 8 ', deferrals: '2', expected: '9', felt: '4.4', starts: '3' };
    const task = noteToTask('A', numbers, '', TODAY);
    assert.equal(task.minutes, 30);
    assert.equal(task.urgency, 8);
    assert.equal(task.deferrals, 2);
    assert.equal(task.expected, 9);
    assert.equal(task.felt, 4);
    assert.equal(task.starts, 3);
  });

  it('brings a number saved as text back into range like any other', () => {
    const task = noteToTask('A', { minutes: '2', urgency: '12', deferrals: '-1' }, '', TODAY);
    assert.equal(task.minutes, 5);
    assert.equal(task.urgency, 10);
    assert.equal(task.deferrals, 0);
  });

  it('takes any other text for nobody having said', () => {
    for (const text of ['', '  ', 'soon', '30 min', '8/10', '1e2', '0x1f', 'Infinity', '--3', '3.']) {
      const task = noteToTask('A', { minutes: text, urgency: text, expected: text, starts: text }, '', TODAY);
      assert.equal(task.minutes, null, `for ${JSON.stringify(text)}`);
      assert.equal(task.urgency, null, `for ${JSON.stringify(text)}`);
      assert.equal(task.expected, null, `for ${JSON.stringify(text)}`);
      assert.equal(task.starts, 0, `for ${JSON.stringify(text)}`);
    }
  });

  it('reads dread only from a real true', () => {
    assert.equal(noteToTask('A', { dread: true }, '', TODAY).flaggedDread, true);
    assert.equal(noteToTask('A', { dread: 1 }, '', TODAY).flaggedDread, false);
  });
});
