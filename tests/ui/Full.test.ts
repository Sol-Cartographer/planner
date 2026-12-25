import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Task } from '../../src/core/types.ts';
import { makeTask } from '../helpers.ts';
import { drawFocus } from './drawn.ts';
import { TOMORROW, URGENT, openSession } from './sessions.ts';

const AWAY = makeTask({ id: 'away', title: 'Away', reviewOn: TOMORROW });
const WAITING = makeTask({ id: 'waiting', title: 'Waiting', waitingOn: 'Sam' });

/** Where the screen begins, and what has the keyboard there, once these keys were pressed. */
async function pressing(keys: string[], tasks: Task[]) {
  const { session } = await openSession({ tasks });
  const screen = await drawFocus(session);
  for (const key of keys) await screen.press(key);
  const { activeElement, body } = screen.page();
  return { keyboardOn: activeElement.textContent, list: activeElement.closest('section'), scrolledTo: body.querySelector('.focus__scroll')?.scrollTop };
}

describe('Full', () => {
  const lists: [string, Task[], string][] = [
    ['what is put away', [URGENT, WAITING, AWAY], 'Put away'],
    ['what waits on others when nothing else is put away', [URGENT, WAITING], 'Waiting on others'],
  ];
  for (const [what, tasks, title] of lists) {
    it(`begins at ${what} when “Put away · see all” opened it, with the keyboard there`, async () => {
      const { keyboardOn, list, scrolledTo } = await pressing(['Put away · see all'], tasks);
      assert.equal(keyboardOn, title);
      assert.equal(scrolledTo, list?.offsetTop);
    });
  }

  it('begins at its top when the switch opens it after that, with the keyboard on the switch', async () => {
    const { keyboardOn, scrolledTo } = await pressing(['Put away · see all', 'Calm', 'Full'], [URGENT, AWAY]);
    assert.deepEqual([keyboardOn, scrolledTo], ['Full', 0]);
  });

  it('says of each card how long Start runs on it', async () => {
    const { session } = await openSession({ tasks: [{ ...URGENT, timer: 12 }] });
    session.setMode('full');
    const screen = await drawFocus(session);
    assert.match(screen.page().body.textContent, /Main · 12 minutes/);
  });
});
