import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  carriedLines,
  dailyLogDay,
  dailyLogDays,
  logNoteName,
  withDayLines,
  withLogLine,
} from '../../src/store/lognote.ts';

const MONDAY = '2026-12-14';
const TUESDAY = '2026-12-15';
const WEDNESDAY = '2026-12-16';

/** A note from its lines, ending in one newline as every log note does. */
const note = (...lines: string[]) => `${lines.join('\n')}\n`;

describe('logNoteName', () => {
  it('names the month a day falls in', () => {
    assert.equal(logNoteName(MONDAY), '2026-12');
    assert.equal(logNoteName('2027-01-01'), '2027-01');
  });
});

describe('dailyLogDay', () => {
  it('reads the day from the name of an old daily note', () => {
    assert.equal(dailyLogDay('2026-12-14'), '2026-12-14');
  });

  it('does not take a month note for a daily one', () => {
    assert.equal(dailyLogDay('2026-12'), null);
  });

  it('refuses names that are not days, and days that do not exist', () => {
    assert.equal(dailyLogDay('notes'), null);
    assert.equal(dailyLogDay('2026-12-14 copy'), null);
    assert.equal(dailyLogDay('2026-02-30'), null);
    assert.equal(dailyLogDay(''), null);
  });

  it('refuses a day written any other way than Focus wrote it, so the day always leads back to that note', () => {
    assert.equal(dailyLogDay('2026-12-5'), null);
    assert.equal(dailyLogDay(' 2026-12-14'), null);
  });
});

describe('dailyLogDays', () => {
  it('picks the daily notes out of a folder and puts them oldest first', () => {
    const names = ['2026-12', '2026-12-14', 'notes', '2026-11-30', '2026-12-02', '2026-11'];
    assert.deepEqual(dailyLogDays(names), ['2026-11-30', '2026-12-02', '2026-12-14']);
  });

  it('finds none in a folder that has only month notes', () => {
    assert.deepEqual(dailyLogDays(['2026-11', '2026-12']), []);
  });
});

describe('withLogLine', () => {
  it('makes just the one section in an empty note', () => {
    assert.equal(withLogLine('', MONDAY, '10:42 started “Reply to the landlord”'), note('## 2026-12-14', '', '- 10:42 started “Reply to the landlord”'));
  });

  it('adds to the day’s section when it is there', () => {
    const before = note('## 2026-12-14', '', '- 10:42 started');
    assert.equal(withLogLine(before, MONDAY, '10:47 finished'), note('## 2026-12-14', '', '- 10:42 started', '- 10:47 finished'));
  });

  it('starts a later day at the end, one blank line after the day before', () => {
    const before = note('## 2026-12-14', '', '- 10:42 started');
    assert.equal(withLogLine(before, TUESDAY, '09:01 opened'), note('## 2026-12-14', '', '- 10:42 started', '', '## 2026-12-15', '', '- 09:01 opened'));
  });

  it('writes a month exactly as the format says', () => {
    const lines: [string, string][] = [
      [MONDAY, '10:42 started “Reply to the landlord”'],
      [MONDAY, '10:47 finished “Reply to the landlord”'],
      [TUESDAY, '09:01 opened · layout instrument'],
    ];
    const text = lines.reduce((soFar, [day, line]) => withLogLine(soFar, day, line), '');
    assert.equal(
      text,
      [
        '## 2026-12-14',
        '',
        '- 10:42 started “Reply to the landlord”',
        '- 10:47 finished “Reply to the landlord”',
        '',
        '## 2026-12-15',
        '',
        '- 09:01 opened · layout instrument',
        '',
      ].join('\n'),
    );
  });

  it('puts a day between the days on either side of it', () => {
    const before = note('## 2026-12-14', '', '- a', '', '## 2026-12-16', '', '- c');
    assert.equal(withLogLine(before, TUESDAY, 'b'), note('## 2026-12-14', '', '- a', '', '## 2026-12-15', '', '- b', '', '## 2026-12-16', '', '- c'));
  });

  it('puts a day before every later day', () => {
    const before = note('## 2026-12-15', '', '- b');
    assert.equal(withLogLine(before, MONDAY, 'a'), note('## 2026-12-14', '', '- a', '', '## 2026-12-15', '', '- b'));
  });

  it('adds to an earlier day without disturbing the days after it', () => {
    const before = note('## 2026-12-14', '', '- a', '', '## 2026-12-15', '', '- b');
    assert.equal(withLogLine(before, MONDAY, 'a2'), note('## 2026-12-14', '', '- a', '- a2', '', '## 2026-12-15', '', '- b'));
  });

  it('always adds, because the same minute can log the same words twice', () => {
    const once = withLogLine('', MONDAY, '10:42 started');
    assert.equal(withLogLine(once, MONDAY, '10:42 started'), note('## 2026-12-14', '', '- 10:42 started', '- 10:42 started'));
  });

  describe('what the person wrote', () => {
    it('keeps text above the first day exactly', () => {
      const before = note('# December', 'A hard month.', '', '## 2026-12-15', '', '- b');
      assert.equal(withLogLine(before, MONDAY, 'a'), note('# December', 'A hard month.', '', '## 2026-12-14', '', '- a', '', '## 2026-12-15', '', '- b'));
      assert.equal(withLogLine(before, WEDNESDAY, 'c'), note('# December', 'A hard month.', '', '## 2026-12-15', '', '- b', '', '## 2026-12-16', '', '- c'));
    });

    it('keeps a note that has no days yet, and starts the first day below it', () => {
      assert.equal(withLogLine('My log', MONDAY, 'a'), note('My log', '', '## 2026-12-14', '', '- a'));
    });

    it('keeps other lines inside a day, and adds after the last of them', () => {
      const before = note('## 2026-12-14', '', '- a', '', 'That call went better than I feared.', '', '', '## 2026-12-15', '', '- b');
      assert.equal(
        withLogLine(before, MONDAY, 'a2'),
        note('## 2026-12-14', '', '- a', '', 'That call went better than I feared.', '- a2', '', '', '## 2026-12-15', '', '- b'),
      );
    });

    it('does not take a heading of theirs for a day', () => {
      const before = note('## 2026-12-14', '', '- a', '', '## Thoughts', '', 'Some.', '', '### 2026-12-15', 'not a day');
      assert.equal(
        withLogLine(before, TUESDAY, 'b'),
        note('## 2026-12-14', '', '- a', '', '## Thoughts', '', 'Some.', '', '### 2026-12-15', 'not a day', '', '## 2026-12-15', '', '- b'),
      );
    });

    it('fills in a day whose heading has nothing under it yet', () => {
      assert.equal(withLogLine('## 2026-12-14', MONDAY, 'a'), note('## 2026-12-14', '', '- a'));
      assert.equal(withLogLine(note('## 2026-12-14', '## 2026-12-15', '', '- b'), MONDAY, 'a'), note('## 2026-12-14', '', '- a', '', '## 2026-12-15', '', '- b'));
      assert.equal(withLogLine(note('## 2026-12-14', '', '## 2026-12-15', '', '- b'), MONDAY, 'a'), note('## 2026-12-14', '', '- a', '', '## 2026-12-15', '', '- b'));
    });

    it('puts a blank line before a new day when the text above has none', () => {
      const before = note('## 2026-12-14', '- a', '## 2026-12-16', '- c');
      assert.equal(withLogLine(before, TUESDAY, 'b'), note('## 2026-12-14', '- a', '', '## 2026-12-15', '', '- b', '', '## 2026-12-16', '- c'));
    });
  });

  it('ends the note with one newline, however it ended before', () => {
    assert.equal(withLogLine('## 2026-12-14\n\n- a', MONDAY, 'a2'), note('## 2026-12-14', '', '- a', '- a2'));
    assert.equal(withLogLine('## 2026-12-14\n\n- a\n\n\n', MONDAY, 'a2'), note('## 2026-12-14', '', '- a', '- a2'));
    assert.equal(withLogLine('## 2026-12-14\n\n- a\n\n\n', TUESDAY, 'b'), note('## 2026-12-14', '', '- a', '', '## 2026-12-15', '', '- b'));
  });
});

describe('carriedLines', () => {
  it('carries every bullet of a daily note as it was written', () => {
    assert.deepEqual(carriedLines('- 10:42 started “Reply to the landlord”\n- 10:47 finished “Reply to the landlord”\n'), [
      '- 10:42 started “Reply to the landlord”',
      '- 10:47 finished “Reply to the landlord”',
    ]);
  });

  it('carries what the person added too, and leaves the blank lines behind', () => {
    assert.deepEqual(carriedLines('- 10:42 started\n\nA rough morning.\n  - with a nested point\n\n'), [
      '- 10:42 started',
      'A rough morning.',
      '  - with a nested point',
    ]);
  });

  it('carries a heading as a bullet of its words, so it can never be read as a day', () => {
    assert.deepEqual(carriedLines('# Monday\n## 2026-12-01\n  ### Later ###\n- 10:42 started\n'), [
      '- Monday',
      '- 2026-12-01',
      '- Later ###',
      '- 10:42 started',
    ]);
  });

  it('leaves alone a # that is not a heading', () => {
    assert.deepEqual(carriedLines('#tag on its own\n- fixed #42\n##\n'), ['#tag on its own', '- fixed #42', '##']);
  });

  it('carries the lines of frontmatter without its fences', () => {
    assert.deepEqual(carriedLines('---\ntags: [log]\nmood: flat\n---\n- 10:42 started\n'), ['tags: [log]', 'mood: flat', '- 10:42 started']);
  });

  it('carries a rule further down, and a fence that never closes, as written', () => {
    assert.deepEqual(carriedLines('- a\n---\n- b\n'), ['- a', '---', '- b']);
    assert.deepEqual(carriedLines('---\n- a\n'), ['---', '- a']);
  });

  it('reads a note saved with Windows line endings', () => {
    assert.deepEqual(carriedLines('- a\r\n- b\r\n'), ['- a', '- b']);
  });

  it('carries nothing from an empty note', () => {
    assert.deepEqual(carriedLines(''), []);
    assert.deepEqual(carriedLines('\n  \n'), []);
  });
});

describe('withDayLines', () => {
  const daily = '- 10:42 started\n- 10:47 finished\n';

  it('makes the day’s section from an old daily note', () => {
    assert.equal(withDayLines('', MONDAY, carriedLines(daily)), note('## 2026-12-14', '', '- 10:42 started', '- 10:47 finished'));
  });

  it('puts the day at its place among the days already there', () => {
    const month = note('## 2026-12-14', '', '- a', '', '## 2026-12-16', '', '- c');
    assert.equal(withDayLines(month, TUESDAY, ['- b', 'and a remark']), note('## 2026-12-14', '', '- a', '', '## 2026-12-15', '', '- b', 'and a remark', '', '## 2026-12-16', '', '- c'));
  });

  it('puts the carried lines first in their day, in their own order, above what the month note already has', () => {
    const month = note('## 2026-12-14', '', '- 11:00 opened', '- 11:05 started');
    assert.equal(
      withDayLines(month, MONDAY, carriedLines(daily)),
      note('## 2026-12-14', '', '- 10:42 started', '- 10:47 finished', '- 11:00 opened', '- 11:05 started'),
    );
  });

  it('puts them first without disturbing the days on either side', () => {
    const month = note('## 2026-12-13', '', '- z', '', '## 2026-12-14', '', '- 11:00 opened', '', '## 2026-12-15', '', '- b');
    assert.equal(
      withDayLines(month, MONDAY, carriedLines(daily)),
      note('## 2026-12-13', '', '- z', '', '## 2026-12-14', '', '- 10:42 started', '- 10:47 finished', '- 11:00 opened', '', '## 2026-12-15', '', '- b'),
    );
  });

  it('keeps what the person wrote in that day exactly, below the carried lines', () => {
    const month = '# December\n\n## 2026-12-14\n\nThat call went better than I feared.\n\n\n- 11:00 opened\n\n\n## 2026-12-15\n- b\n';
    assert.equal(
      withDayLines(month, MONDAY, ['- 10:42 started']),
      '# December\n\n## 2026-12-14\n\n- 10:42 started\nThat call went better than I feared.\n\n\n- 11:00 opened\n\n\n## 2026-12-15\n- b\n',
    );
  });

  it('fills in a day whose heading has nothing under it, or no blank line after it', () => {
    assert.equal(withDayLines('## 2026-12-14', MONDAY, ['- a']), note('## 2026-12-14', '', '- a'));
    assert.equal(withDayLines(note('## 2026-12-14'), MONDAY, ['- a']), note('## 2026-12-14', '', '- a'));
    assert.equal(withDayLines(note('## 2026-12-14', '- b'), MONDAY, ['- a']), note('## 2026-12-14', '', '- a', '- b'));
    assert.equal(withDayLines(note('## 2026-12-14', '## 2026-12-15', '', '- b'), MONDAY, ['- a']), note('## 2026-12-14', '', '- a', '', '## 2026-12-15', '', '- b'));
    assert.equal(withDayLines(note('## 2026-12-14', '', '## 2026-12-15', '', '- b'), MONDAY, ['- a']), note('## 2026-12-14', '', '- a', '', '## 2026-12-15', '', '- b'));
  });

  it('changes nothing when the same daily note is merged a second time', () => {
    const once = withDayLines(note('## 2026-12-13', '', '- z'), MONDAY, carriedLines(daily));
    assert.equal(withDayLines(once, MONDAY, carriedLines(daily)), once);
  });

  it('adds only the lines that are not there yet, first in the day like any others', () => {
    const month = note('## 2026-12-14', '', '- 10:47 finished');
    assert.equal(withDayLines(month, MONDAY, carriedLines(daily)), note('## 2026-12-14', '', '- 10:42 started', '- 10:47 finished'));
  });

  it('counts copies: a line wanted twice and there once is added once', () => {
    const month = note('## 2026-12-14', '', '- same');
    const merged = withDayLines(month, MONDAY, ['- same', '- same']);
    assert.equal(merged, note('## 2026-12-14', '', '- same', '- same'));
    assert.equal(withDayLines(merged, MONDAY, ['- same', '- same']), merged);
  });

  it('looks only at that day: the same words on another day do not count', () => {
    const month = note('## 2026-12-14', '', '- 09:00 opened');
    assert.equal(withDayLines(month, TUESDAY, ['- 09:00 opened']), note('## 2026-12-14', '', '- 09:00 opened', '', '## 2026-12-15', '', '- 09:00 opened'));
  });

  it('leaves the note untouched, byte for byte, when there is nothing to add', () => {
    const untidy = 'My log\n\n\n## 2026-12-14\n- a\n\n\n';
    assert.equal(withDayLines(untidy, MONDAY, ['- a']), untidy);
    assert.equal(withDayLines(untidy, TUESDAY, []), untidy);
    assert.equal(withDayLines('', MONDAY, []), '');
  });
});
