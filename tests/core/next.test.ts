import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays } from '../../src/core/dates.ts';
import { FOCUS_ACTION } from '../../src/core/handoff.ts';
import { LIST_DONE_STEP } from '../../src/core/minitasks.ts';
import { nextNoteText, nextUp } from '../../src/core/next.ts';
import { DREAD_AFTER_DEFERRALS } from '../../src/core/rank.ts';
import { toCard } from '../../src/core/run.ts';
import { deferTask, putAway } from '../../src/core/tasks.ts';
import { TODAY, makeTask } from '../helpers.ts';

const TOMORROW = addDays(TODAY, 1);

const INVOICE = makeTask({ id: 'invoice', title: 'Send the invoice', step: 'Open last month’s invoice and change the date.' });
const RENT = makeTask({ id: 'rent', title: 'Pay the rent', step: 'Open the bank.' });
const DREADED = makeTask({ id: 'dentist', title: 'Call the dentist', step: 'Find the number.', flaggedDread: true });

describe('nextUp', () => {
  describe('while a card is on screen', () => {
    it('names the card’s task and step', () => {
      const run = [toCard(INVOICE, 'main')];
      assert.deepEqual(nextUp(run, 0, [INVOICE], TODAY), { title: INVOICE.title, step: INVOICE.step });
    });

    it('names the card at the position, not the first of the run', () => {
      const run = [toCard(INVOICE, 'warmUp'), toCard(RENT, 'main')];
      assert.deepEqual(nextUp(run, 1, [INVOICE, RENT], TODAY), { title: RENT.title, step: RENT.step });
    });

    it('takes the title from the newest copy of the task', () => {
      const run = [toCard(INVOICE, 'main')];
      const renamed = { ...INVOICE, title: 'Send the March invoice' };
      assert.equal(nextUp(run, 0, [renamed], TODAY)?.title, 'Send the March invoice');
    });

    it('falls back to the card’s own copy when the task is not among the tasks', () => {
      const run = [toCard(INVOICE, 'main')];
      assert.equal(nextUp(run, 0, [], TODAY)?.title, INVOICE.title);
    });

    it('takes the step from the card, which is gentler for a dreaded task never started', () => {
      const card = toCard(DREADED, 'main');
      assert.notEqual(card.step, DREADED.step);
      assert.equal(nextUp([card], 0, [DREADED], TODAY)?.step, card.step);
    });

    it('keeps a step the card was given in place of the task’s', () => {
      const smaller = { ...toCard(INVOICE, 'main'), step: 'Only open the folder.' };
      assert.equal(nextUp([smaller], 0, [INVOICE], TODAY)?.step, 'Only open the folder.');
    });

    it('does not look past the card, even at a task that will rank above it tomorrow', () => {
      const pressing = makeTask({ id: 'pressing', title: 'Pressing', due: TOMORROW });
      const run = [toCard(RENT, 'main')];
      assert.equal(nextUp(run, 0, [RENT, pressing], TODAY)?.title, RENT.title);
    });
  });

  describe('when the run is complete or empty', () => {
    it('names the first task tomorrow’s ranking offers', () => {
      const dueSoon = makeTask({ id: 'soon', title: 'Due soon', due: addDays(TODAY, 2) });
      const run = [toCard(RENT, 'main')];
      assert.deepEqual(nextUp(run, 1, [RENT, dueSoon], TODAY), { title: 'Due soon', step: dueSoon.step });
    });

    it('names a task put off with “Not today”, which today’s ranking would leave out', () => {
      const putOff = putAway(deferTask(INVOICE, TODAY), TODAY);
      assert.deepEqual(nextUp([], 0, [putOff], TODAY), { title: INVOICE.title, step: INVOICE.step });
    });

    it('gives the step the card will show: the gentler one for a dreaded task never started', () => {
      assert.equal(nextUp([], 0, [DREADED], TODAY)?.step, toCard(DREADED, 'main').step);
    });

    it('gives the gentler step to a task put off often enough to count as dreaded', () => {
      const avoided = makeTask({ id: 'avoided', deferrals: DREAD_AFTER_DEFERRALS, reviewOn: TOMORROW });
      assert.equal(nextUp([], 0, [avoided], TODAY)?.step, toCard(avoided, 'main').step);
      assert.notEqual(toCard(avoided, 'main').step, avoided.step);
    });

    it('leaves out a finished task', () => {
      assert.equal(nextUp([toCard(RENT, 'main')], 1, [{ ...RENT, done: TODAY }], TODAY), null);
    });

    it('leaves out one that was done today and is back tomorrow, and names it once that day is here', () => {
      const pills = makeTask({ title: 'Take the pills', comesBack: 'every day', reviewOn: TOMORROW, lastDone: `${TODAY}T08:14:00` });
      assert.equal(nextUp([], 0, [pills], TODAY), null);
      assert.equal(nextUp([], 0, [pills], TOMORROW)?.title, 'Take the pills');
    });

    it('leaves out a task waiting on someone', () => {
      assert.equal(nextUp([], 0, [makeTask({ waitingOn: 'Sam' })], TODAY), null);
    });

    it('leaves out a task put away beyond tomorrow', () => {
      assert.equal(nextUp([], 0, [makeTask({ reviewOn: addDays(TODAY, 2) })], TODAY), null);
    });

    it('is null with no tasks at all', () => {
      assert.equal(nextUp([], 0, [], TODAY), null);
    });
  });
});

describe('nextNoteText', () => {
  it('is the title, the first step and the way back into Focus', () => {
    assert.equal(
      nextNoteText({ title: INVOICE.title, step: INVOICE.step }),
      'Send the invoice\n\nFirst: Open last month’s invoice and change the date.\n\n[Open Focus](obsidian://focus)\n',
    );
  });

  it('does not call it the first step when the whole list is ticked', () => {
    const packed = makeTask({ title: 'Pack', miniTasks: [{ text: 'Fold the shirts', done: true }] });
    assert.equal(nextNoteText(nextUp([], 0, [packed], TODAY)), `Pack\n\n${LIST_DONE_STEP}\n\n[Open Focus](obsidian://focus)\n`);
  });

  it('leaves the step’s paragraph out when there is no step', () => {
    assert.equal(nextNoteText({ title: 'Send the invoice', step: '' }), 'Send the invoice\n\n[Open Focus](obsidian://focus)\n');
    assert.equal(nextNoteText({ title: 'Send the invoice', step: '   ' }), 'Send the invoice\n\n[Open Focus](obsidian://focus)\n');
  });

  it('says nothing is waiting, and how a first card comes about', () => {
    assert.equal(
      nextNoteText(null),
      'Nothing is waiting.\n\nCatch a thought and it becomes your first card.\n\n[Open Focus](obsidian://focus)\n',
    );
  });

  it('builds the link from Focus’s own address', () => {
    assert.ok(nextNoteText(null).endsWith(`[Open Focus](obsidian://${FOCUS_ACTION})\n`));
  });

  it('makes the title and the step plain, so the note adds no backlink and no tag to the vault', () => {
    const text = nextNoteText({ title: 'Pay [[Rent|the rent]] #home', step: 'Open [the bank](https://bank.example) #money' });
    assert.equal(text, 'Pay the rent \\#home\n\nFirst: Open the bank \\#money\n\n[Open Focus](obsidian://focus)\n');
  });

  it('keeps a title or step typed over several lines on one line', () => {
    const text = nextNoteText({ title: 'Send\nthe invoice', step: 'Open it.\n\nChange the date.' });
    assert.equal(text, 'Send the invoice\n\nFirst: Open it. Change the date.\n\n[Open Focus](obsidian://focus)\n');
  });

  it('never says a day, a count or a time', () => {
    const texts = [nextNoteText(null), nextNoteText({ title: 'Task', step: 'Open the file.' })];
    for (const text of texts) assert.doesNotMatch(text, /today|tomorrow|\d/i);
  });
});
