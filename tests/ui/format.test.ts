import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Task } from '../../src/core/types.ts';
import { DEFAULT_SETTINGS } from '../../src/settings.ts';
import {
  backWords,
  clockText,
  elapsedMinutesShare,
  elapsedShare,
  factsAsked,
  factsSaid,
  feelingName,
  listLinkText,
  plannedText,
  progressText,
  rewardMarks,
  tidyQuestion,
} from '../../src/ui/format.ts';
import type { Timer } from '../../src/ui/session.ts';
import { TODAY, makeTask } from '../helpers.ts';

const timer = (left: number, total = 300): Timer => ({ total, left, kind: 'start' });

const WITH_SECONDS = { minutes: true, seconds: true };
const MINUTES_ONLY = { minutes: true, seconds: false };
const NO_NUMBERS = { minutes: false, seconds: false };
const SECONDS_ALONE = { minutes: false, seconds: true };

describe('clockText', () => {
  it('shows minutes and seconds, each as two digits', () => {
    assert.equal(clockText(timer(299), WITH_SECONDS), '04:59');
    assert.equal(clockText(timer(300), WITH_SECONDS), '05:00');
    assert.equal(clockText(timer(9), WITH_SECONDS), '00:09');
  });

  it('reads 24:59 a second into a 25-minute timer', () => {
    assert.equal(clockText({ total: 1500, left: 1499, kind: 'keep-going' }, WITH_SECONDS), '24:59');
  });

  it('shows whole minutes left when seconds are off, counting a started minute', () => {
    assert.equal(clockText(timer(300), MINUTES_ONLY), '5 min left');
    assert.equal(clockText(timer(241), MINUTES_ONLY), '5 min left');
    assert.equal(clockText(timer(240), MINUTES_ONLY), '4 min left');
    assert.equal(clockText(timer(1499, 1500), MINUTES_ONLY), '25 min left');
  });

  it('says “Last minute” for the last one, with no number to watch', () => {
    assert.equal(clockText(timer(60), MINUTES_ONLY), 'Last minute');
    assert.equal(clockText(timer(1), MINUTES_ONLY), 'Last minute');
  });

  it('shows no numbers at all when minutes are off', () => {
    assert.equal(clockText(timer(299), NO_NUMBERS), null);
  });

  it('treats seconds without minutes as no numbers, since seconds alone tell no time', () => {
    assert.equal(clockText(timer(299), SECONDS_ALONE), null);
  });
});

describe('elapsedShare', () => {
  it('goes from 0 to 1 over the timer, whatever its length', () => {
    assert.equal(elapsedShare(timer(300)), 0);
    assert.equal(elapsedShare(timer(0)), 1);
    assert.equal(elapsedShare({ total: 1500, left: 750, kind: 'keep-going' }), 0.5);
  });
});

describe('elapsedMinutesShare', () => {
  it('moves only when another whole minute has gone', () => {
    assert.deepEqual([300, 241, 240, 181, 1, 0].map((left) => elapsedMinutesShare(timer(left))), [0, 0, 0.2, 0.2, 0.8, 1]);
  });
});

describe('rewardMarks', () => {
  it('is one mark for each piece, timber first', () => {
    assert.deepEqual(rewardMarks({ timber: 2, stone: 1 }), ['timber', 'timber', 'stone']);
  });

  it('stops at a handful, however large the gain', () => {
    assert.equal(rewardMarks({ timber: 40, stone: 3 }).length, 6);
  });
});

describe('what is known about a task', () => {
  const EVERYTHING = DEFAULT_SETTINGS.look.parts;
  const RATED = makeTask({ minutes: 90, urgency: 8, due: '2026-12-26' });
  const UNSAID = makeTask({ minutes: null });

  it('is said in a few words, the length first', () => {
    assert.deepEqual(factsSaid(RATED, EVERYTHING, TODAY), ['About 1 h 30 min', 'Urgency 8', 'Due 26 Dec']);
  });

  it('is also how often it comes back', () => {
    assert.deepEqual(factsSaid({ ...UNSAID, comesBack: 'every 2 weeks' }, EVERYTHING, TODAY), ['Every 2 weeks']);
  });

  const lastTimes: [string, string, string[]][] = [
    ['before all else when it was done already the same day', `${TODAY}T00:10:00`, ['Last done at 00:10 today', 'Every day']],
    ['without the time when nobody wrote that down', TODAY, ['Last done today', 'Every day']],
    ['only on the same day', '2026-12-14T23:50:00', ['Every day']],
  ];
  for (const [how, lastDone, facts] of lastTimes) {
    it(`is that it was done ${how}`, () => {
      assert.deepEqual(factsSaid({ ...UNSAID, comesBack: 'every day', lastDone }, EVERYTHING, TODAY), facts);
    });
  }

  it('never holds the length the rules assume while nobody has said one', () => {
    assert.deepEqual(factsSaid(UNSAID, EVERYTHING, TODAY), []);
  });

  it('leaves out what the person has switched off, but always the due date they wrote', () => {
    assert.deepEqual(factsSaid(RATED, { ...EVERYTHING, length: false, urgency: false }, TODAY), ['Due 26 Dec']);
  });

  const { length, urgency } = { length: { minutes: 30 }, urgency: { urgency: 5 } };
  const questions: [string, Partial<Task>, Partial<typeof EVERYTHING>, string | null][] = [
    ['both when neither is said', {}, {}, 'How long, how urgent?'],
    ['only the length when that is missing', urgency, {}, 'How long?'],
    ['only the urgency when that is missing', length, {}, 'How urgent?'],
    ['nothing once both are said', { ...length, ...urgency }, {}, null],
    ['nothing about a part that is switched off', {}, { urgency: false }, 'How long?'],
    ['nothing at all with both switched off', {}, { urgency: false, length: false }, null],
  ];
  for (const [what, said, parts, question] of questions) {
    it(`asks ${what}`, () => assert.equal(factsAsked({ ...UNSAID, ...said }, { ...EVERYTHING, ...parts }), question));
  }
});

describe('when a task is back', () => {
  const cases: [string, string][] = [
    ['2026-12-16', 'tomorrow'],
    ['2026-12-18', 'on Friday'],
    ['2026-12-21', 'on Monday'],
    ['2026-12-22', 'on 22 Dec'],
    ['2027-01-25', 'on 25 Jan'],
  ];
  for (const [day, words] of cases) {
    it(`is said as ${words}`, () => assert.equal(backWords(day, TODAY), words));
  }
});

describe('how far along a list is', () => {
  const listOf = (done: number, total: number) =>
    makeTask({ miniTasks: Array.from({ length: total }, (_, place) => ({ text: `Part ${place + 1}`, done: place < done })) });

  const lists: [string, Task, string | null, string][] = [
    ['no list', makeTask(), null, 'Break it up'],
    ['one that is begun', listOf(2, 5), '2 of 5 mini tasks', '2 of 5 · see all'],
    ['one that is not begun, without a nought', listOf(0, 5), '5 mini tasks', 'See all 5'],
    ['a list of one, whose link does not count it', listOf(0, 1), '1 mini task', 'See all'],
    ['one that is all ticked', listOf(3, 3), '3 of 3 mini tasks', '3 of 3 · see all'],
  ];
  for (const [what, task, progress, link] of lists) {
    it(`is said for ${what}`, () => {
      assert.equal(progressText(task), progress);
      assert.equal(listLinkText(task, false), link);
    });
  }

  it('is not said on a card that is only a look', () => {
    assert.equal(listLinkText(listOf(0, 12), true), 'See all');
    assert.equal(listLinkText(makeTask(), true), 'Break it up');
  });
});

describe('when something is planned', () => {
  const days: [string, string][] = [
    [TODAY, 'Planned for 14:00'],
    ['2026-12-16', 'Planned for Wed 14:00'],
    ['2026-12-21', 'Planned for Mon 14:00'],
    ['2026-12-22', 'Planned for 22 Dec 14:00'],
  ];
  for (const [day, words] of days) {
    it(`reads ${words}`, () => assert.equal(plannedText({ day, time: '14:00', minutes: 30, taskId: 'task' }, TODAY), words));
  }
});

describe('tidyQuestion', () => {
  it('says both moves, how many, and where the emptied daily notes go', () => {
    assert.equal(
      tidyQuestion({ finished: 12, dailyLogs: 9 }),
      '12 finished tasks move to archive, and 9 daily logs are joined into one note per month. Nothing is deleted: the emptied daily notes go to the trash.',
    );
  });

  it('says only the finished tasks when there are no daily logs, with no word about the trash', () => {
    assert.equal(tidyQuestion({ finished: 12, dailyLogs: 0 }), '12 finished tasks move to archive. Nothing is deleted.');
  });

  it('says only the daily logs when no finished task is out of place', () => {
    assert.equal(
      tidyQuestion({ finished: 0, dailyLogs: 9 }),
      '9 daily logs are joined into one note per month. Nothing is deleted: the emptied daily notes go to the trash.',
    );
  });

  it('speaks of one task and one log in the singular', () => {
    assert.equal(tidyQuestion({ finished: 1, dailyLogs: 0 }), '1 finished task moves to archive. Nothing is deleted.');
    assert.equal(
      tidyQuestion({ finished: 0, dailyLogs: 1 }),
      "1 daily log is joined into its month's note. Nothing is deleted: the emptied daily note goes to the trash.",
    );
    assert.equal(
      tidyQuestion({ finished: 1, dailyLogs: 1 }),
      "1 finished task moves to archive, and 1 daily log is joined into its month's note. Nothing is deleted: the emptied daily note goes to the trash.",
    );
  });

  it('keeps each count with its own noun when one is singular and the other plural', () => {
    assert.equal(
      tidyQuestion({ finished: 1, dailyLogs: 3 }),
      '1 finished task moves to archive, and 3 daily logs are joined into one note per month. Nothing is deleted: the emptied daily notes go to the trash.',
    );
  });
});

describe('a feeling in a word', () => {
  const words: [number, string][] = [
    [2, 'Barely'],
    [7, 'A lot'],
    [8, 'A lot'],
    [10, 'Awful'],
  ];
  for (const [rating, word] of words) {
    it(`is “${word}” for ${rating}`, () => assert.equal(feelingName(rating), word));
  }
});
