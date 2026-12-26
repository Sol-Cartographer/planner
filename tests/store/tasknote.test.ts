import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_STEP } from '../../src/core/tasks.ts';
import type { Task } from '../../src/core/types.ts';
import { fieldsOf, newNote, noteToTask, readTask } from '../../src/store/tasknote.ts';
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
  comesBack: 'every 2 weeks',
  timer: 12,
  reviewOn: '2026-12-18',
  waitingOn: 'Sam',
  created: '2026-12-01',
  done: '2026-12-14',
  lastDone: '2026-12-14T09:12:00',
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

describe('fieldsOf', () => {
  it('gives every field but the mini tasks under a readable key, in a fixed order', () => {
    const fields = {
      title: 'File the taxes',
      why: 'The refund pays the rent.',
      step: 'Find last year’s return.',
      'pick-up': 'Stopped at the rental income page.',
      minutes: 120,
      urgency: 8,
      due: '2026-12-22',
      'comes-back': 'every 2 weeks',
      timer: 12,
      'review-on': '2026-12-18',
      'waiting-on': 'Sam',
      created: '2026-12-01',
      done: '2026-12-14',
      'last-done': '2026-12-14T09:12:00',
      deferrals: 3,
      'last-deferred': '2026-12-12',
      dread: true,
      expected: 9,
      felt: 4,
      starts: 2,
      'last-started': '2026-12-13',
      source: '[[Projects/Taxes]]',
    };
    assert.deepEqual(Object.entries(fieldsOf(FULL_TASK)), Object.entries(fields));
  });

  it('keeps the key of an empty field, so the note shows what can be filled in', () => {
    const fields = fieldsOf(makeTask({ why: '', minutes: null }));
    for (const key of ['why', 'pick-up', 'due', 'timer', 'minutes', 'urgency']) assert.equal(fields[key], null, key);
  });
});

describe('noteToTask', () => {
  it('reads back exactly what was written', () => {
    for (const task of [FULL_TASK, makeTask()]) assert.deepEqual(readTask(task.id, newNote(task), TODAY), task);
  });

  it('makes a whole task from a note without frontmatter', () => {
    assert.deepEqual(noteToTask('Call the bank', {}, '', TODAY), {
      id: 'Call the bank',
      title: 'Call the bank',
      why: '',
      step: DEFAULT_STEP,
      minutes: null,
      urgency: null,
      miniTasks: [],
      due: null,
      comesBack: null,
      timer: null,
      reviewOn: null,
      waitingOn: null,
      created: TODAY,
      done: null,
      lastDone: null,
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
        'comes-back': 7,
        timer: 'short',
        'review-on': 20261218,
        'waiting-on': 7,
        created: 'a while ago',
        done: true,
        'last-done': 'this morning',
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
      comesBack: null,
      timer: null,
      reviewOn: null,
      waitingOn: null,
      created: TODAY,
      done: null,
      lastDone: null,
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

  it('reads the checkboxes in the body as mini tasks', () => {
    const task = noteToTask('A', {}, '\nPage two.\n\n- [x] Page one\n- [ ] Page two\n', TODAY);
    assert.deepEqual(task.miniTasks, [
      { text: 'Page one', done: true },
      { text: 'Page two', done: false },
    ]);
  });

  it('accepts a day typed without leading zeros and refuses one that does not exist', () => {
    assert.equal(noteToTask('A', { due: '2027-1-5' }, '', TODAY).due, '2027-01-05');
    assert.equal(noteToTask('A', { due: '2026-02-30' }, '', TODAY).due, null);
  });

  it('reads how often it comes back however that was typed, and what cannot be read as never', () => {
    assert.equal(noteToTask('A', { 'comes-back': 'Weekly' }, '', TODAY).comesBack, 'every week');
    assert.equal(noteToTask('A', { 'comes-back': 'every monday' }, '', TODAY).comesBack, null);
  });

  const moments: [string, string | null][] = [
    ['2026-12-25T09:12:37', '2026-12-25T09:12:37'],
    ['2026-12-25T09:12', '2026-12-25T09:12:00'],
    ['2026-12-25 9:12', '2026-12-25T09:12:00'],
    ['2026-12-25', '2026-12-25'],
    ['2026-12-25 at noon', '2026-12-25'],
    ['2026-12-25 9:12 pm', '2026-12-25'],
    ['2026-12-25T09:12:37AM', '2026-12-25'],
    ['2026-02-30T09:12:00', null],
    ['09:12', null],
  ];
  for (const [typed, lastDone] of moments) {
    it(`reads that it was last done at “${typed}” as ${lastDone}`, () => {
      assert.equal(noteToTask('A', { 'last-done': typed }, '', TODAY).lastDone, lastDone);
    });
  }

  it('brings hand-edited numbers back into range', () => {
    const task = noteToTask(
      'A',
      { minutes: 100000, timer: 300, urgency: 12, expected: 15, felt: 0, deferrals: -2, starts: 2.6 },
      '',
      TODAY,
    );
    assert.equal(task.minutes, 480);
    assert.equal(task.timer, 180);
    assert.equal(task.urgency, 10);
    assert.equal(task.expected, 10);
    assert.equal(task.felt, 1);
    assert.equal(task.deferrals, 0);
    assert.equal(task.starts, 3);
  });

  it('reads a number that was saved as text, in every property that holds one', () => {
    const numbers = { minutes: '30', timer: '12', urgency: ' 8 ', deferrals: '2', expected: '9', felt: '4.4', starts: '3' };
    const task = noteToTask('A', numbers, '', TODAY);
    assert.equal(task.minutes, 30);
    assert.equal(task.timer, 12);
    assert.equal(task.urgency, 8);
    assert.equal(task.deferrals, 2);
    assert.equal(task.expected, 9);
    assert.equal(task.felt, 4);
    assert.equal(task.starts, 3);
  });

  it('brings a number saved as text back into range like any other', () => {
    const task = noteToTask('A', { minutes: '9000', urgency: '12', deferrals: '-1' }, '', TODAY);
    assert.equal(task.minutes, 480);
    assert.equal(task.urgency, 10);
    assert.equal(task.deferrals, 0);
  });

  it('takes a length below one minute for nobody having said', () => {
    for (const typed of [0, -5, '0']) {
      const { minutes, timer } = noteToTask('A', { minutes: typed, timer: typed }, '', TODAY);
      assert.deepEqual([minutes, timer], [null, null], `for ${JSON.stringify(typed)}`);
    }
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
