import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Block } from '../../src/core/types.ts';
import { blockLine, parseBlocks, withDayBlocks, withDayChanged } from '../../src/store/plannote.ts';
import { TODAY } from '../helpers.ts';

describe('the plan note', () => {
  const YESTERDAY = '2026-12-14';
  const TOMORROW = '2026-12-16';
  const tax: Block = { day: TODAY, time: '14:00', minutes: 45, taskId: 'Tax upload' };
  const invoice: Block = { day: TODAY, time: '10:00', minutes: 25, taskId: 'Send the invoice' };

  /** The one block today that this line is read as. */
  const read = (line: string) => parseBlocks(line, TODAY, TODAY)[0];

  it('writes a block with a link to its task, and reads it back', () => {
    assert.equal(blockLine(tax), `- ${TODAY} 14:00-14:45 [[Tax upload]]`);
    assert.deepEqual(read(blockLine(tax)), tax);
  });

  it('takes the task from a link of any shape, or from plain words', () => {
    const shapes = [
      '[[Tax upload]]',
      '[[Focus/archive/Tax upload]]',
      '[[Tax upload|the tax thing]]',
      '[[Focus/tasks/Tax upload.md|Tax upload]]',
      '[[ Tax upload ]]',
      '[[Tax upload]] (bring the folder, ask [[Sam]])',
      'Tax upload',
      'Tax upload.md',
      'Focus/tasks/Tax upload',
    ];
    for (const shape of shapes) assert.deepEqual(read(`- ${TODAY} 14:00-14:45 ${shape}`), tax, shape);
  });

  it('reads back a task whose note was named by hand with brackets in it', () => {
    const odd = { ...tax, taskId: 'Invoice [draft]' };
    assert.deepEqual(read(blockLine(odd)), odd);
  });

  it('reads lines with odd spacing and either dash', () => {
    for (const line of [`*   ${TODAY}  14:00 – 14:45   [[Tax upload]]  `, `\t- ${TODAY} 14:00 -14:45 [[Tax upload]]\r`]) {
      assert.deepEqual(read(line), tax, line);
    }
  });

  it('takes a block written without an end, or with one that is not after its start, to last half an hour', () => {
    for (const clock of ['14:00', '14:00-14:00', '14:00-13:00']) {
      assert.deepEqual(read(`- ${TODAY} ${clock} [[Tax upload]]`), { ...tax, minutes: 30 }, clock);
    }
  });

  it('writes a block that would run past midnight as ending there', () => {
    const late: Block = { ...tax, time: '23:50', minutes: 45 };
    assert.equal(blockLine(late), `- ${TODAY} 23:50-24:00 [[Tax upload]]`);
    assert.deepEqual(read(blockLine(late)), { ...late, minutes: 10 });
  });

  it('ignores headings, remarks, days that do not exist and lines that name no task', () => {
    const text = [
      '# My plan',
      `${TODAY} 14:00-14:45 [[Tax upload]]`,
      '- 2026-02-30 14:00-14:45 [[Tax upload]]',
      `- ${TODAY} after lunch [[Tax upload]]`,
      `- ${TODAY} 14:00-14:45`,
      `- ${TODAY} 14:00-14:45 [[Focus/]]`,
      '- [[Tax upload]]',
    ].join('\n');
    assert.deepEqual(parseBlocks(text, '2026-01-01', '2026-12-31'), []);
  });

  it('reads a span of days, the first and the last included', () => {
    const text = [YESTERDAY, TODAY, TOMORROW].map((day) => blockLine({ ...tax, day })).join('\n');
    const days = (from: string, to: string) => parseBlocks(text, from, to).map((block) => block.day);
    assert.deepEqual(days(TODAY, TODAY), [TODAY]);
    assert.deepEqual(days(TODAY, TOMORROW), [TODAY, TOMORROW]);
    assert.deepEqual(days(TOMORROW, YESTERDAY), []);
  });

  describe('keeping a day’s blocks', () => {
    /** The note with these as today's blocks, written today. */
    const written = (text: string, blocks: readonly Block[]) => withDayBlocks(text, TODAY, TODAY, blocks);

    it('starts an empty note with them, in order of time', () => {
      assert.equal(written('', [tax, invoice]), `${blockLine(invoice)}\n${blockLine(tax)}\n`);
    });

    it('adds a day the note does not hold yet at the end', () => {
      assert.equal(written('What this is.\n\n', [tax]), `What this is.\n\n${blockLine(tax)}\n`);
      assert.equal(written('- a remark', [tax]), `- a remark\n${blockLine(tax)}\n`);
    });

    it('replaces the day’s old lines where they were, and leaves the person’s own text and later days alone', () => {
      const before = ['---', 'tags: [planning]', '---', '# My plan', '', '- buy stamps', ''];
      const after = [
        '',
        `   some words about ${TODAY}, with odd   spacing`,
        `- ${TODAY} is the day of the call`,
        `* ${TOMORROW}   9:00 – 10:00   [[Tax upload|taxes]]`,
        `- ${TOMORROW} 11:00-11:25 [[Reply to the landlord]]`,
        '',
        '## Later',
        '',
      ];
      const old = [`- ${TODAY} 09:00-09:25 [[Reply to the landlord]]`, `- ${TODAY} 11:00 [[Book the dentist]]`];
      const text = [...before, ...old, ...after].join('\n');
      assert.equal(written(text, [tax, invoice]), [...before, blockLine(invoice), blockLine(tax), ...after].join('\n'));
    });

    it('brings lines of the day that stood apart together where the first of them was', () => {
      const text = `- ${TODAY} 09:00-09:25 [[a]]\nWords between.\n- ${TODAY} 11:00-11:25 [[b]]\nWords after.`;
      assert.equal(written(text, [invoice, tax]), `${blockLine(invoice)}\n${blockLine(tax)}\nWords between.\nWords after.`);
    });

    it('takes the day’s lines out when it has no blocks any more', () => {
      assert.equal(written(`a\n${blockLine(tax)}\nb\n`, []), 'a\nb\n');
      assert.equal(written('a\nb', []), 'a\nb');
      assert.equal(written('', []), '');
    });

    it('changes nothing when the same day is written twice', () => {
      const text = [
        'Words.',
        `- ${YESTERDAY} 09:00-09:25 [[a]]`,
        `- ${TODAY} 9:00 - 9:25 [[a]] twice`,
        '\t- under it',
        '',
        `- ${TODAY} 9:00 - 9:25 [[a]] twice`,
        `- ${TOMORROW} 09:00 [[b]]`,
      ].join('\n');
      for (const blocks of [[], [tax], [tax, invoice], [{ ...tax, taskId: 'a' }], parseBlocks(text, TODAY, TODAY)]) {
        const once = written(text, blocks);
        assert.equal(written(once, blocks), once);
      }
    });

    it('writes only that day’s blocks, so another day can never be doubled', () => {
      const text = `${blockLine({ ...tax, day: TOMORROW })}\n`;
      assert.equal(written(text, [tax, { ...tax, day: TOMORROW }]), `${text}${blockLine(tax)}\n`);
    });

    it('does not reorder the list it is given', () => {
      const blocks = Object.freeze([tax, invoice]);
      written('', blocks);
      assert.deepEqual(blocks, [tax, invoice]);
    });

    describe('what the person added to a block', () => {
      const byHand = `*  ${TODAY}  14:00 – 14:45  [[Focus/tasks/Tax upload|taxes]], bring the folder\n\t- the blue one`;
      const later: Block = { ...tax, time: '16:00', minutes: 60 };

      it('stays as it is with a block that stays', () => {
        assert.equal(written(`${byHand}\n`, [tax, invoice]), `${blockLine(invoice)}\n${byHand}\n`);
      });

      it('goes along with a block that is moved, on its line and under it, and only the time changes', () => {
        const text = `${blockLine(invoice)}\n${byHand}\nMy own line.\n`;
        const moved = `*  ${TODAY} 16:00-17:00 [[Focus/tasks/Tax upload|taxes]], bring the folder\n\t- the blue one`;
        assert.equal(written(text, [later, { ...invoice, time: '17:10' }]), `${moved}\n${blockLine({ ...invoice, time: '17:10' })}\nMy own line.\n`);
      });

      it('goes with the right one of two blocks of the same task, whichever of them is moved', () => {
        const early: Block = { ...tax, time: '09:00', minutes: 25 };
        const [first, second] = [`${blockLine(early)} first half`, `${blockLine(tax)} second half`];
        const text = `${first}\n${second}\n`;
        assert.equal(written(text, [{ ...early, time: '11:00' }, tax]), `- ${TODAY} 11:00-11:25 [[Tax upload]] first half\n${second}\n`);
        assert.equal(written(text, [early, later]), `${first}\n- ${TODAY} 16:00-17:00 [[Tax upload]] second half\n`);
      });

      it('stays when the block itself is gone, without the time and below the blocks that are left', () => {
        const left = '*  [[Focus/tasks/Tax upload|taxes]], bring the folder\n\t- the blue one';
        assert.equal(written(`${byHand}\n- my own line\n`, []), `${left}\n- my own line\n`);
        assert.equal(written(`${byHand}\n- my own line\n`, [invoice]), `${blockLine(invoice)}\n${left}\n- my own line\n`);
        assert.equal(written(`${blockLine(tax)}\n  only under it\n`, []), '- [[Tax upload]]\n  only under it\n');
      });

      it('is only what stands further in: not the next line of the same list, and never another block', () => {
        assert.equal(written(`- Today\n\t${blockLine(tax)}\n\t- my own line\n`, []), '- Today\n\t- my own line\n');
        assert.equal(written(`${blockLine(invoice)}\n\t${blockLine(tax)}\n`, [tax]), `\t${blockLine(tax)}\n`);
      });
    });

    describe('plans of days gone by', () => {
      const LAST_WEEK = '2026-12-08';

      it('go when the plan is written, however they are spaced and whatever folder Obsidian put in the link', () => {
        const old = [
          blockLine({ ...tax, day: YESTERDAY }),
          blockLine({ ...invoice, day: LAST_WEEK }),
          `  *  ${YESTERDAY}  9:00 – 9:25   [[Focus/archive/Tax upload.md]]  `,
          `- ${YESTERDAY} 16:00 [[Tax upload]]`,
        ];
        assert.equal(written(['Words.', '', ...old, blockLine(invoice), ''].join('\n'), [tax]), `Words.\n\n${blockLine(tax)}\n`);
        assert.equal(written(['Words.', '', ...old, ''].join('\n'), []), 'Words.\n\n');
      });

      it('leaves everything the person wrote as it is, byte for byte, their words on or under an old plan too', () => {
        const theirs = [
          `# Week of ${LAST_WEEK}`,
          `- ${YESTERDAY} 09:00-09:25 [[Tax upload]] went well`,
          `-   ${YESTERDAY}  9:30 – 9:45   [[Tax upload|the tax thing]]`,
          `- ${YESTERDAY} 10:00-10:25 [[Tax upload]]`,
          '\t- asked Sam about the form',
          `- ${YESTERDAY} 11:00-12:00 Gym`,
          `- call [[Sam]] about ${YESTERDAY} 14:00`,
          `- ${YESTERDAY} was a good day  `,
          `> ${blockLine({ ...tax, day: YESTERDAY })}`,
          '',
        ];
        assert.equal(written([...theirs, blockLine({ ...invoice, day: YESTERDAY }), ''].join('\n'), [tax]), [...theirs, blockLine(tax), ''].join('\n'));
      });

      it('leaves today and later days, whichever day is written', () => {
        const [now, then] = [blockLine(tax), blockLine({ ...tax, day: TOMORROW })];
        const text = `${blockLine({ ...tax, day: YESTERDAY })}\n${now}\n${then}\n`;
        assert.equal(withDayBlocks(text, TOMORROW, TODAY, [{ ...invoice, day: TOMORROW }]), `${now}\n${blockLine({ ...invoice, day: TOMORROW })}\n`);
        assert.equal(withDayBlocks(text, TODAY, YESTERDAY, [tax]), text);
      });

      it('writes the day it is asked to write, even when that day has just gone by', () => {
        const late: Block = { ...tax, day: YESTERDAY };
        assert.equal(withDayBlocks('', YESTERDAY, TODAY, [late]), `${blockLine(late)}\n`);
        assert.equal(withDayBlocks(`${blockLine(late)}\nWords.\n`, YESTERDAY, TODAY, [late]), `${blockLine(late)}\nWords.\n`);
      });
    });
  });

  it('hands a day’s blocks to a change as the text has them, and writes what it gives back', () => {
    const text = `${blockLine(tax)}\n${blockLine({ ...tax, day: TOMORROW })}\n- ${TODAY} 18:00 - 19:00 Gym\n`;
    const seen: Block[][] = [];
    const changed = withDayChanged(text, TODAY, TODAY, (blocks) => {
      seen.push(blocks);
      return [...blocks, invoice];
    });
    assert.deepEqual(seen, [[tax, { day: TODAY, time: '18:00', minutes: 60, taskId: 'Gym' }]]);
    assert.equal(withDayChanged(text, TOMORROW, TODAY, (blocks) => blocks), text);
    assert.equal(changed, `${blockLine(invoice)}\n${blockLine(tax)}\n- ${TODAY} 18:00 - 19:00 Gym\n${blockLine({ ...tax, day: TOMORROW })}\n`);
  });
});
