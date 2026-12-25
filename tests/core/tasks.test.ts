import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  DEFAULT_MINUTES,
  DEFAULT_STEP,
  MAX_MINUTES,
  MAX_TIMER_MINUTES,
  MIN_MINUTES,
  PUT_AWAY_DAYS,
  cleanMinutes,
  cleanRating,
  cleanTimer,
  deferTask,
  editTask,
  newTask,
  putAway,
  rateExpected,
  rateFelt,
  receiveWaiting,
  sameTask,
  startTask,
  withWinAnswers,
  workMinutes,
} from '../../src/core/tasks.ts';
import type { TaskEdit } from '../../src/core/tasks.ts';
import type { Task } from '../../src/core/types.ts';
import { TODAY, makeTask } from '../helpers.ts';

const TOMORROW = '2026-12-16';

describe('cleanMinutes', () => {
  it('rounds to whole minutes', () => {
    assert.equal(cleanMinutes(24.6), 25);
  });

  it('keeps the length between one minute and eight hours', () => {
    assert.equal(cleanMinutes(0), MIN_MINUTES);
    assert.equal(cleanMinutes(-30), MIN_MINUTES);
    assert.equal(cleanMinutes(1000), MAX_MINUTES);
    assert.equal(cleanMinutes(MIN_MINUTES), 1);
    assert.equal(cleanMinutes(MAX_MINUTES), 480);
  });

  it('is null for anything that is not a number, because then nobody has said', () => {
    assert.equal(cleanMinutes(undefined), null);
    assert.equal(cleanMinutes(null), null);
    assert.equal(cleanMinutes(Number.NaN), null);
    assert.equal(cleanMinutes(Number.POSITIVE_INFINITY), null);
    assert.equal(cleanMinutes('30'), null);
  });
});

describe('cleanTimer', () => {
  it('keeps the timer between one minute and three hours', () => {
    assert.equal(cleanTimer(0), MIN_MINUTES);
    assert.equal(cleanTimer(12.4), 12);
    assert.equal(cleanTimer(300), MAX_TIMER_MINUTES);
    assert.equal(cleanTimer(MAX_TIMER_MINUTES), 180);
  });

  it('is null for anything that is not a number, because then it runs as long as usual', () => {
    for (const value of [undefined, null, Number.NaN, '12']) assert.equal(cleanTimer(value), null);
  });
});

describe('workMinutes', () => {
  it('is the estimate when there is one', () => {
    assert.equal(workMinutes(makeTask({ minutes: 40 })), 40);
  });

  it('is the length the rules assume while nobody has said', () => {
    assert.equal(DEFAULT_MINUTES, 25);
    assert.equal(workMinutes(makeTask({ minutes: null })), DEFAULT_MINUTES);
  });
});

describe('cleanRating', () => {
  it('rounds and keeps the rating between 1 and 10', () => {
    assert.equal(cleanRating(6.6), 7);
    assert.equal(cleanRating(0), 1);
    assert.equal(cleanRating(11), 10);
  });

  it('is null for anything that is not a number', () => {
    assert.equal(cleanRating(null), null);
    assert.equal(cleanRating(Number.NaN), null);
    assert.equal(cleanRating('7'), null);
  });
});

describe('newTask', () => {
  it('fills every field of a task made from only a title', () => {
    assert.deepEqual(newTask({ title: 'Reply to the landlord' }, 'Reply to the landlord', TODAY), {
      id: 'Reply to the landlord',
      title: 'Reply to the landlord',
      why: '',
      step: 'Open a draft to the landlord. Write one ugly sentence.',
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

  it('keeps what the draft gives, trimmed', () => {
    const task = newTask(
      {
        title: '  File the taxes ',
        why: ' The refund pays the rent. ',
        step: ' Find last year’s return. ',
        minutes: 120,
        urgency: 8,
        miniTasks: [' Print  the form ', 'Post it'],
        due: '2026-12-22',
        waitingOn: ' Sam ',
      },
      'File the taxes',
      TODAY,
    );
    assert.equal(task.title, 'File the taxes');
    assert.equal(task.why, 'The refund pays the rent.');
    assert.equal(task.step, 'Find last year’s return.');
    assert.equal(task.minutes, 120);
    assert.equal(task.urgency, 8);
    assert.deepEqual(task.miniTasks, [
      { text: 'Print the form', done: false },
      { text: 'Post it', done: false },
    ]);
    assert.equal(task.due, '2026-12-22');
    assert.equal(task.waitingOn, 'Sam');
  });

  it('rounds the estimate and keeps it in range', () => {
    assert.equal(newTask({ title: 'A', minutes: 24.6 }, 'A', TODAY).minutes, 25);
    assert.equal(newTask({ title: 'A', minutes: 0 }, 'A', TODAY).minutes, MIN_MINUTES);
    assert.equal(newTask({ title: 'A', minutes: 9000 }, 'A', TODAY).minutes, MAX_MINUTES);
    assert.equal(newTask({ title: 'A', minutes: Number.NaN }, 'A', TODAY).minutes, null);
    assert.equal(newTask({ title: 'A', minutes: null }, 'A', TODAY).minutes, null);
  });

  it('rounds the rating of its urgency and keeps it from 1 to 10', () => {
    assert.equal(newTask({ title: 'A', urgency: 6.6 }, 'A', TODAY).urgency, 7);
    assert.equal(newTask({ title: 'A', urgency: 0 }, 'A', TODAY).urgency, 1);
    assert.equal(newTask({ title: 'A', urgency: 11 }, 'A', TODAY).urgency, 10);
    assert.equal(newTask({ title: 'A', urgency: null }, 'A', TODAY).urgency, null);
  });

  it('takes a pasted list as its mini tasks, one for each line', () => {
    const draft = { title: 'A', miniTasks: ['- [ ] Buy milk\n- [x] Buy bread', '  '] };
    assert.deepEqual(newTask(draft, 'A', TODAY).miniTasks, [
      { text: 'Buy milk', done: false },
      { text: 'Buy bread', done: true },
    ]);
  });

  it('uses the default step when the step is blank', () => {
    assert.equal(newTask({ title: 'A', step: '   ' }, 'A', TODAY).step, DEFAULT_STEP);
  });

  it('takes the id as title when the title is blank', () => {
    assert.equal(newTask({ title: '  ' }, 'Task', TODAY).title, 'Task');
  });

  it('treats a blank name to wait on as not waiting', () => {
    assert.equal(newTask({ title: 'A', waitingOn: ' ' }, 'A', TODAY).waitingOn, null);
    assert.equal(newTask({ title: 'A', waitingOn: null }, 'A', TODAY).waitingOn, null);
  });

  it('drops a due date that is not a real day', () => {
    assert.equal(newTask({ title: 'A', due: 'next Friday' }, 'A', TODAY).due, null);
    assert.equal(newTask({ title: 'A', due: '2026-02-30' }, 'A', TODAY).due, null);
    assert.equal(newTask({ title: 'A', due: null }, 'A', TODAY).due, null);
  });
});

describe('deferTask', () => {
  it('adds one deferral and records the day', () => {
    const deferred = deferTask(makeTask(), TODAY);
    assert.equal(deferred.deferrals, 1);
    assert.equal(deferred.lastDeferred, TODAY);
  });

  it('counts at most one deferral per day', () => {
    const once = deferTask(makeTask(), TODAY);
    const twice = deferTask(once, TODAY);
    assert.equal(twice.deferrals, 1);
    assert.notEqual(twice, once);
  });

  it('counts again on a later day', () => {
    const deferred = deferTask(deferTask(makeTask(), TODAY), TOMORROW);
    assert.equal(deferred.deferrals, 2);
    assert.equal(deferred.lastDeferred, TOMORROW);
  });
});

describe('putAway', () => {
  it('hides the task until tomorrow by default', () => {
    assert.equal(PUT_AWAY_DAYS, 1);
    assert.equal(putAway(makeTask(), TODAY).reviewOn, '2026-12-16');
  });

  it('takes another number of days', () => {
    assert.equal(putAway(makeTask(), TODAY, 20).reviewOn, '2027-01-04');
  });

  it('does not count as a deferral', () => {
    assert.equal(putAway(makeTask(), TODAY).deferrals, 0);
  });
});

describe('startTask', () => {
  it('counts the start and records the day', () => {
    const started = startTask(makeTask({ starts: 2, lastStarted: '2026-12-10' }), TODAY);
    assert.equal(started.starts, 3);
    assert.equal(started.lastStarted, TODAY);
  });
});

describe('receiveWaiting', () => {
  it('makes the task active again without finishing it', () => {
    const received = receiveWaiting(makeTask({ waitingOn: 'Sam' }));
    assert.equal(received.waitingOn, null);
    assert.equal(received.done, null);
  });
});

describe('rateExpected and rateFelt', () => {
  it('record a rating', () => {
    assert.equal(rateExpected(makeTask(), 8).expected, 8);
    assert.equal(rateFelt(makeTask(), 3).felt, 3);
  });

  it('keep the rating a whole number from 1 to 10', () => {
    assert.equal(rateExpected(makeTask(), 0).expected, 1);
    assert.equal(rateExpected(makeTask(), 14).expected, 10);
    assert.equal(rateFelt(makeTask(), 2.4).felt, 2);
    assert.equal(rateFelt(makeTask(), -3).felt, 1);
  });

  it('leave the other rating alone', () => {
    const rated = rateFelt(rateExpected(makeTask(), 9), 4);
    assert.equal(rated.expected, 9);
    assert.equal(rated.felt, 4);
  });
});

describe('every change', () => {
  it('returns a new task and leaves the given one as it was', () => {
    const task = makeTask({ waitingOn: 'Sam' });
    const before = { ...task };
    const changed = [
      deferTask(task, TODAY),
      putAway(task, TODAY),
      startTask(task, TODAY),
      receiveWaiting(task),
      rateExpected(task, 5),
      rateFelt(task, 5),
    ];
    for (const result of changed) assert.notEqual(result, task);
    assert.deepEqual(task, before);
  });
});

describe('withWinAnswers', () => {
  it('takes the feeling and the line for next time', () => {
    const answered = withWinAnswers(makeTask(), 4, ' Page two. ', '', '');
    assert.equal(answered.felt, 4);
    assert.equal(answered.pickUp, 'Page two.');
  });

  it('keeps what the note says where nothing was answered', () => {
    const task = makeTask({ felt: 6, pickUp: 'Page one.' });
    assert.deepEqual(withWinAnswers(task, null, '  ', 'Page one.', 'Page one.'), task);
  });
});

describe('editTask', () => {
  const shown = makeTask({ title: 'Tax upload', step: 'Open the file.', due: '2026-12-20', timer: 12, minutes: 40, urgency: 6 });
  /** The sheet as it opened, with some fields filled in differently. */
  const sheet = (changes: Partial<TaskEdit> = {}): TaskEdit => ({
    title: 'Tax upload',
    step: 'Open the file.',
    due: '2026-12-20',
    comesBack: null,
    timer: 12,
    minutes: 40,
    urgency: 6,
    ...changes,
  });

  const changes: [string, Partial<TaskEdit>, Partial<Task>][] = [
    ['a title', { title: ' Send the taxes ' }, { title: 'Send the taxes' }],
    ['a first step', { step: 'Find the letter.' }, { step: 'Find the letter.' }],
    ['a due date', { due: '2026-12-5' }, { due: '2026-12-05' }],
    ['no due date', { due: '' }, { due: null }],
    ['how often it comes back', { comesBack: 'every week' }, { comesBack: 'every week' }],
    ['how long Start runs, brought into range', { timer: 300 }, { timer: MAX_TIMER_MINUTES }],
    ['that Start runs as long as usual', { timer: null }, { timer: null }],
    ['a length, brought into range', { minutes: 0 }, { minutes: MIN_MINUTES }],
    ['no length', { minutes: null }, { minutes: null }],
    ['a rating', { urgency: 9 }, { urgency: 9 }],
    ['no rating', { urgency: null }, { urgency: null }],
  ];
  for (const [what, change, result] of changes) {
    it(`takes ${what} from the sheet`, () => {
      assert.deepEqual(editTask(shown, shown, sheet(change)), { ...shown, ...result });
    });
  }

  it('keeps the title, the step and the date when they come back blank or unreadable', () => {
    assert.equal(editTask(shown, shown, sheet({ title: ' ', step: '', due: '2026-02-30' })), shown);
  });

  describe('with a title that was saved while it was typed, and is taken out again', () => {
    const saved = { ...shown, title: 'Send the taxes' };
    const titleOver = (title: string) => editTask({ ...shown, title }, saved, sheet({ title: '' }), shown).title;

    it('goes back to the one from before', () => assert.equal(titleOver('Send the taxes'), 'Tax upload'));

    it('leaves one that somebody else has written since', () => assert.equal(titleOver('Ask Ana'), 'Ask Ana'));
  });

  it('leaves every field the person did not touch as the note has it by now', () => {
    const now = { ...shown, step: 'Find the letter.', due: '2026-12-18', minutes: 90, urgency: 9, pickUp: 'Page two.' };
    assert.deepEqual(editTask(now, shown, sheet({ title: 'Send the taxes' })), { ...now, title: 'Send the taxes' });
  });

  it('gives the very same task back when nothing was changed', () => {
    const now = { ...shown, due: null };
    assert.equal(editTask(now, shown, sheet()), now);
  });
});

describe('sameTask', () => {
  const task = makeTask({ miniTasks: [{ text: 'Find the bag', done: false, remarks: ['  the red one'] }] });

  it('is true for a copy, also when a list without remarks says so in another way', () => {
    assert.equal(sameTask(task, structuredClone(task)), true);
    const plain = makeTask({ miniTasks: [{ text: 'a', done: false }] });
    assert.equal(sameTask(plain, makeTask({ miniTasks: [{ done: false, text: 'a', remarks: [] }] })), true);
  });

  const differences: [string, Partial<Task>][] = [
    ['a field', { due: TODAY }],
    ['a tick', { miniTasks: [{ text: 'Find the bag', done: true, remarks: ['  the red one'] }] }],
    ['a remark', { miniTasks: [{ text: 'Find the bag', done: false, remarks: ['  the blue one'] }] }],
    ['a mini task more', { miniTasks: [...task.miniTasks, { text: 'Fold the shirts', done: false }] }],
  ];
  for (const [what, change] of differences) {
    it(`is false once ${what} differs`, () => assert.equal(sameTask(task, { ...task, ...change }), false));
  }
});
