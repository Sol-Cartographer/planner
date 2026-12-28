import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { listOf } from '../../src/core/rings.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import type { Mode } from '../../src/ui/session.ts';
import { TODAY } from '../helpers.ts';
import { drawFocus } from './drawn.ts';
import { openWithRings } from './rings.ts';
import { OPENED_TODAY, URGENT } from './sessions.ts';

const LINE = /Your plan does not ring yet\./;
const KEY = 'Set it now';

/** A screen of Focus on a phone whose shortcut did not set what was planned. */
async function openUnset(mode: Mode) {
  const appointments = [{ day: TODAY, time: '15:00', title: 'Dentist', minutes: null }];
  const store = new MemoryStore({ progress: OPENED_TODAY, tasks: [URGENT], appointments });
  store.rings.list = listOf([{ when: `${TODAY} 15:00`, title: 'Dentist', alarm: true, link: 'obsidian://focus?ring=1' }]);
  const opened = await openWithRings({ store });
  opened.session.setMode(mode);
  const screen = await drawFocus(opened.session);
  return { ...opened, screen, words: () => screen.page().body.textContent };
}

describe('that the plan does not ring yet', () => {
  it('is said on the Day, and on no other screen', async () => {
    const said: boolean[] = [];
    for (const mode of ['day', 'calm', 'full'] as const) said.push(LINE.test((await openUnset(mode)).words()));
    assert.deepEqual(said, [true, false, false]);
  });

  it('is said with a key that runs the shortcut, and no more once that has set it', async () => {
    const { screen, phone, leaveFor, words } = await openUnset('day');
    await screen.press(KEY);
    assert.equal(phone.runs, 1);
    await leaveFor(5, true);
    assert.doesNotMatch(words(), LINE);
  });

  it('goes without leaving the keyboard nowhere', async () => {
    const { screen, leaveFor } = await openUnset('day');
    await screen.press(KEY);
    await leaveFor(5, true);
    assert.ok(screen.page().activeElement.matches('[aria-pressed="true"]'));
  });
});
