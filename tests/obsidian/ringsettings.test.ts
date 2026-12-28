import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';

import type { RingSettings } from '../../src/settings.ts';
import { Setting } from './obsidian.ts';
import { loadPlugin, settled } from './plugin.ts';

const NOTES = { 'Focus/tasks/Call mum.md': '', 'Focus/plan.md': '- 2026-12-17 14:00-14:30 [[Call mum]]\n' };
const SWITCH = 'Ring while Obsidian is closed';
const ALARM = 'As an alarm';
const DAILY_WORD = 'A word a day at';

const row = (name: string) => Setting.named.get(name) as Setting;

/** Presses a switch, or types all of a text at once. */
async function set(name: string, value: unknown): Promise<void> {
  row(name).type(value as string);
  await settled();
}

/** The settings page in front, with or without a tab behind it. */
async function openPage(rings: Partial<RingSettings>, { hasTab = true } = {}) {
  const loaded = await loadPlugin(NOTES, { rings: { on: false, alarm: true, dailyWordAt: '10:00', ...rings } });
  if (hasTab) await loaded.run('Open');
  loaded.page.open();
  await settled();
  const { page, vault } = loaded.app;
  /** Runs the shortcut in its own app, and comes back to the page. */
  const setAndReturn = async () => {
    page.hide();
    vault.texts.set('Focus/rings-set.json', vault.texts.get('Focus/rings.json') ?? '');
    page.show();
    await settled();
  };
  return { ...loaded, setAndReturn };
}

describe('ringing on iPhone, on the settings page', () => {
  beforeEach(() => mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-15T12:00:00') }));

  it('is one switch until it is on', async () => {
    await openPage({});
    const shown = () => [ALARM, DAILY_WORD].map((name) => row(name).isShown);
    assert.deepEqual(shown(), [false, false]);
    assert.match(row(SWITCH).desc, /how to get the shortcut\.$/);
    await set(SWITCH, true);
    assert.deepEqual(shown(), [true, true]);
  });

  it('says how things stand, from the first run of the shortcut to the next change', async () => {
    const { setAndReturn } = await openPage({});
    await set(SWITCH, true);
    assert.match(row(SWITCH).desc, /Nothing is set yet\. Run the shortcut “Focus rings” once\.$/);
    await setAndReturn();
    assert.match(row(SWITCH).desc, /Set to ring until Friday 18 Dec\.$/);
    await set(ALARM, false);
    assert.match(row(SWITCH).desc, /The last changes are not set yet\./);
  });

  it('says nothing of that any more when it is switched off before the answer is there', async () => {
    const { plugin } = await openPage({});
    let arrive: (words: string) => void = () => undefined;
    plugin.rings.standing = () => new Promise((resolve) => (arrive = resolve));
    await set(SWITCH, true);
    await set(SWITCH, false);
    arrive('Set to ring until Friday 18 Dec.');
    await settled();
    assert.match(row(SWITCH).desc, /how to get the shortcut\.$/);
  });

  it('does not call a hard stop set that was only just changed', async () => {
    const { setAndReturn } = await openPage({ on: true });
    await setAndReturn();
    await set('Hard stop', '18:00');
    assert.match(row(SWITCH).desc, /The last changes are not set yet\./);
  });

  it('asks for Focus to be opened while there is no list for want of it', async () => {
    await openPage({ on: true }, { hasTab: false });
    assert.match(row(SWITCH).desc, /Open Focus once, and then run the shortcut/);
  });

  const typed: [string, string, string, string][] = [
    ['is taken as it is typed', '08:30', '08:30', ''],
    ['is none when it is left empty', '', '', ''],
    ['stays as it was while it is no time', '8.30', '10:00', 'Not a time yet. Write it as 10:00.'],
  ];
  for (const [what, text, saved, answer] of typed) {
    it(`the time of the word a day ${what}`, async () => {
      const { plugin } = await openPage({ on: true });
      await set(DAILY_WORD, text);
      assert.equal(plugin.config.rings.dailyWordAt, saved);
      assert.ok(row(DAILY_WORD).desc.endsWith(`Leave it empty for none.${answer}`));
    });
  }
});
