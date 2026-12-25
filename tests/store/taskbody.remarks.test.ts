import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  addMiniTasks,
  moveMiniTask,
  removeMiniTask,
  renameMiniTask,
  tickMiniTask,
} from '../../src/core/minitasks.ts';
import type { Task } from '../../src/core/types.ts';
import { readBody, writeBody } from '../../src/store/taskbody.ts';
import { makeTask } from '../helpers.ts';

/** A body from its lines. */
const body = (...lines: string[]) => lines.join('\n');

/** The body after a change to its task. */
function after(existing: string, change: (task: Task) => Task): string {
  return writeBody(existing, change(makeTask(readBody(existing))));
}

describe('the remarks written under a mini task', () => {
  const existing = body('Intro', '', '- [ ] Call the bank', '\t- ask about the fee', '- [ ] Email Sam', '\t- mention Friday', '', 'Outro');

  it('stay where they are when it is ticked or renamed', () => {
    assert.equal(after(existing, (task) => tickMiniTask(task, 0, true)), existing.replace('- [ ] Call', '- [x] Call'));
    assert.equal(after(existing, (task) => renameMiniTask(task, 1, 'Write to Sam')), existing.replace('Email Sam', 'Write to Sam'));
  });

  it('stay above a new mini task that comes after it', () => {
    assert.equal(after(existing, (task) => addMiniTasks(task, ['Pay'])), existing.replace('Friday\n', 'Friday\n- [ ] Pay\n'));
  });

  it('go where it goes', () => {
    const moved = body('Intro', '', '- [ ] Email Sam', '\t- mention Friday', '- [ ] Call the bank', '\t- ask about the fee', '', 'Outro');
    assert.equal(after(existing, (task) => moveMiniTask(task, 0, 1)), moved);
    assert.equal(after(moved, (task) => moveMiniTask(task, 0, 1)), existing);
  });

  it('go with the blank lines between them', () => {
    const spaced = body('- [ ] a', '', '  one', '', '', '  two', '- [ ] b', 'Outro');
    assert.equal(after(spaced, (task) => moveMiniTask(task, 0, 1)), body('- [ ] b', '- [ ] a', '', '  one', '', '', '  two', 'Outro'));
    assert.equal(after(spaced, (task) => ({ ...task, pickUp: 'New.' })), body('New.', '', '- [ ] a', '', '  one', '', '', '  two', '- [ ] b'));
  });

  it('stay with it under a new pick-up line', () => {
    assert.equal(
      after(existing, (task) => ({ ...task, pickUp: 'New line.' })),
      body('New line.', '', '- [ ] Call the bank', '\t- ask about the fee', '- [ ] Email Sam', '\t- mention Friday'),
    );
  });

  it('go with it when it is taken off the list, and only then', () => {
    assert.equal(after(existing, (task) => removeMiniTask(task, 0)), body('Intro', '', '- [ ] Email Sam', '\t- mention Friday', '', 'Outro'));
    assert.equal(after('Intro\n\n- [ ] a\n  one\n\n  two\n\nOutro', (task) => removeMiniTask(task, 0)), 'Intro\n\nOutro');
  });

  describe('after a mini task that is nested in it', () => {
    const trip = ['- [ ] Plan the trip', '\t- [ ] Book flights', '\t- ask Sam about dates', '\t- [ ] Book a room'];
    const nested = body(...trip, '- [ ] Pack', '\t- the charger', 'Outro');

    it('stay where they are as long as they are still under it', () => {
      assert.equal(after(nested, (task) => tickMiniTask(task, 1, true)), nested.replace('[ ] Book flights', '[x] Book flights'));
      assert.equal(after(nested, (task) => removeMiniTask(task, 1)), nested.replace('\t- [ ] Book flights\n', ''));
      assert.equal(after(nested, (task) => addMiniTasks(task, ['Pay'])), nested.replace('Outro', '- [ ] Pay\nOutro'));
      assert.equal(
        after(nested, (task) => moveMiniTask(task, 3, -1)),
        body(...trip.slice(0, 3), '- [ ] Pack', '\t- the charger', '\t- [ ] Book a room', 'Outro'),
      );
    });

    it('are gathered right below it when they would end up under another', () => {
      assert.equal(
        after(nested, (task) => moveMiniTask(moveMiniTask(task, 3, -1), 2, -1)),
        body('- [ ] Plan the trip', '\t- ask Sam about dates', '- [ ] Pack', '\t- the charger', '\t- [ ] Book flights', '\t- [ ] Book a room', 'Outro'),
      );
    });

    it('go with it too when it is taken off the list', () => {
      assert.equal(
        after(nested, (task) => removeMiniTask(task, 0)),
        body('\t- [ ] Book flights', '\t- [ ] Book a room', '- [ ] Pack', '\t- the charger', 'Outro'),
      );
    });
  });

  it('are told apart by the tick when two mini tasks have the same words', () => {
    const same = body('- [x] Call Sam', '  left a message', '- [ ] Call Sam', '  try the office');
    assert.equal(after(same, (task) => removeMiniTask(task, 0)), body('- [ ] Call Sam', '  try the office'));
    assert.equal(after(same, (task) => removeMiniTask(task, 1)), body('- [x] Call Sam', '  left a message'));
    assert.equal(after(same, (task) => moveMiniTask(task, 0, 1)), body('- [ ] Call Sam', '  try the office', '- [x] Call Sam', '  left a message'));
  });

  it('tell two neighbours apart that say the same', () => {
    const twins = body('\t- [ ] Call Sam', '\t\tleft a message', '- [ ] Call Sam', '  try the office', '- [ ] Pay');
    assert.equal(after(twins, (task) => removeMiniTask(task, 0)), body('- [ ] Call Sam', '  try the office', '- [ ] Pay'));
    assert.equal(after(twins, (task) => removeMiniTask(task, 1)), body('\t- [ ] Call Sam', '\t\tleft a message', '- [ ] Pay'));
  });

  it('go along when it is renamed and moved in one go', () => {
    const change = (task: Task) => moveMiniTask(renameMiniTask(task, 0, 'Ring the bank'), 0, 1);
    const moved = body('Intro', '', '- [ ] Email Sam', '\t- mention Friday', '- [ ] Ring the bank', '\t- ask about the fee', '', 'Outro');
    assert.equal(after(existing, change), moved);
  });

  it('come back in their place when it is put back', () => {
    const { pickUp, miniTasks } = readBody(existing);
    for (const at of miniTasks.keys()) {
      const without = after(existing, (task) => removeMiniTask(task, at));
      assert.equal(writeBody(without, { pickUp, miniTasks }), existing);
    }
  });

  it('stand under it when it is put back, however far in its neighbours are', () => {
    const { pickUp, miniTasks } = readBody('- [ ] a\n  on a\n\t\t- [ ] b\n');
    assert.equal(writeBody('\t\t- [ ] b\n', { pickUp, miniTasks }), '- [ ] a\n  on a\n\t\t- [ ] b\n');
  });

  it('are exactly the ones that are given', () => {
    const { miniTasks: [bank, sam] } = readBody(existing);
    const given = [{ ...bank!, remarks: ['\t- ask for Kim', '', '\t- before noon'] }, { text: sam!.text, done: false }];
    const written = body('Intro', '', '- [ ] Call the bank', '\t- ask for Kim', '', '\t- before noon', '- [ ] Email Sam', '', 'Outro');
    assert.equal(after(existing, (task) => ({ ...task, miniTasks: given })), written);
  });
});
