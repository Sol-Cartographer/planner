import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';

import { RINGS_ADDRESS } from '../../src/core/handoff.ts';
import type { Ring } from '../../src/core/rings.ts';
import type { RingSettings } from '../../src/settings.ts';
import { Platform } from './obsidian.ts';
import { loadPlugin, settled } from './plugin.ts';
import type { StandInApp } from './standin.ts';

const NOW = new Date('2026-12-15T12:00:00');
const LIST = 'Focus/rings.json';
const RECEIPT = 'Focus/rings-set.json';
const NOTES = { 'Focus/tasks/Call mum.md': '---\nstep: Find the number\n---\n', 'Focus/plan.md': '- 2026-12-15 14:00-14:30 [[Call mum]]\n' };
const ON: RingSettings = { on: true, alarm: true, dailyWordAt: '' };

const ringsIn = ({ vault }: StandInApp, path = LIST) => (JSON.parse(vault.texts.get(path) ?? '') as { rings: Ring[] }).rings;
const titlesIn = (app: StandInApp, path = LIST) => ringsIn(app, path).map(({ title }) => title);

/** Focus on an iPhone, open on the day, and the addresses it has opened. */
async function openOnPhone(texts: Record<string, string> = NOTES) {
  mock.timers.enable({ apis: ['Date'], now: NOW });
  Platform.isMobile = true;
  const addresses: string[] = [];
  Object.assign(globalThis, { open: (address: string) => addresses.push(address) });
  const loaded = await loadPlugin(texts, { rings: { ...ON } });
  await loaded.run('Open the day');
  return { ...loaded, addresses, isUnset: () => loaded.session().getState().ringsUnset };
}

afterEach(() => {
  Platform.isMobile = false;
});

describe('the list of what has to ring, in the vault', () => {
  it('is in Focus’s own folder, and its receipt is left to the shortcut', async () => {
    const { app } = await openOnPhone();
    assert.deepEqual(titlesIn(app), ['Call mum: Find the number', 'Hard stop']);
    assert.equal(app.vault.texts.has(RECEIPT), false);
  });

  it('is not there for someone who has not switched it on, whatever they do', async () => {
    const { app, run } = await loadPlugin(NOTES);
    for (const name of ['Open the day', 'Start, or I did it', "I'm stuck", 'Already done']) await run(name);
    assert.deepEqual([...app.vault.texts.keys()].filter((path) => path.includes('rings')), []);
  });

  it('is emptied when it is switched off, also without a tab', async () => {
    const { app, plugin } = await loadPlugin({ [LIST]: '{ "rings": [{ "when": "2030-01-01 09:00" }] }' }, { rings: { ...ON } });
    await plugin.updateSettings(({ rings }) => (rings.on = false));
    await settled();
    assert.deepEqual(titlesIn(app), []);
  });

  it('begins anew in every other folder, also when the same has to ring there', async () => {
    const { app, plugin } = await openOnPhone({ ...NOTES, 'Work/tasks/Tax.md': '', 'Home/tasks/Rent.md': '' });
    for (const folder of ['Work', 'Home']) {
      await plugin.chooseFolder(folder);
      await settled();
      assert.deepEqual(titlesIn(app, `${folder}/rings.json`), ['Hard stop']);
    }
  });

  const outOfSight: [string, (app: StandInApp, isSeen: boolean) => unknown][] = [
    ['stands behind another tab', ({ workspace }, isSeen) => (workspace.leaves[0]!.view!.contentEl.isInFront = isSeen)],
    ['is in a window that nobody sees', ({ page }, isSeen) => (page.hidden = !isSeen)],
  ];
  for (const [where, show] of outOfSight) {
    it(`has no hard stop of a new day while Focus ${where}`, async () => {
      const { app, session } = await openOnPhone();
      const nextDay = async () => {
        mock.timers.tick(24 * 60 * 60 * 1000);
        await session().beat();
        await settled();
        return ringsIn(app).at(-1)?.when;
      };
      show(app, false);
      assert.equal(await nextDay(), '2026-12-15 17:30');
      show(app, true);
      assert.equal(await nextDay(), '2026-12-17 17:30');
    });
  }

  it('has the timer of whichever tab it runs in', async () => {
    const { app, session } = await openOnPhone();
    await app.workspace.getLeaf().setViewState();
    const other = (app.workspace.leaves[1]?.view as unknown as { session: ReturnType<typeof session> }).session;
    other.start();
    await settled();
    assert.equal(session().running, null);
    assert.equal(titlesIn(app)[0], 'Time is up: Call mum');
  });

  it('holds back no note while it takes long to write', async () => {
    const { app, session } = await openOnPhone();
    const { process } = app.vault;
    app.vault.process = (file, change) => (file.path === LIST ? new Promise(() => undefined) : process.call(app.vault, file, change));
    for (const time of ['16:00', '17:00']) {
      void session().day.plan('Call mum', { day: '2026-12-15', time, minutes: 30 });
      await settled();
    }
    assert.match(app.vault.texts.get('Focus/plan.md') ?? '', /16:00[^]*17:00/);
  });
});

describe('the way to have it set', () => {
  it('is the shortcut', async () => {
    const { session, addresses } = await openOnPhone();
    session().setRings();
    assert.deepEqual(addresses, [RINGS_ADDRESS]);
  });

  it('is offered after an absence in which the shortcut did not run, until it has', async () => {
    const { app, isUnset } = await openOnPhone();
    const { page, vault } = app;
    const awayFor = async (seconds: number) => {
      page.hide();
      mock.timers.tick(seconds * 1000);
      page.show();
      await settled();
      return isUnset();
    };
    assert.equal(await awayFor(30), false);
    assert.equal(await awayFor(90), true);
    vault.texts.set(RECEIPT, vault.texts.get(LIST) ?? '');
    assert.equal(await awayFor(10), false);
  });

  it('is no matter on a computer', async () => {
    const { app, run, session } = await loadPlugin(NOTES, { rings: { ...ON } });
    app.vault.texts.set(LIST, '{ "rings": [{ "when": "2030-01-01 09:00" }] }');
    await run('Open the day');
    assert.equal(session().getState().ringsUnset, false);
  });
});
