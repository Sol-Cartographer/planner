import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { chosenAi } from '../../src/ai/provider.ts';
import { DEFAULT_SETTINGS } from '../../src/settings.ts';
import { keepUnsaved, takeUnsaved } from '../../src/ui/saving.ts';
import { Notice, Setting } from './obsidian.ts';
import { loadPlugin, settled } from './plugin.ts';

const TWO_FOLDERS = { 'Focus/tasks/Call mum.md': '', 'Planner/tasks/Tax.md': '' };

/** The plugin with its tab open, and its page of settings in front. */
async function atSettings() {
  const loaded = await loadPlugin(TWO_FOLDERS);
  await loaded.run('Open');
  loaded.page.open();
  return { ...loaded, titles: () => loaded.session().getState().tasks.map(({ title }) => title) };
}

describe('the folder on the settings page', () => {
  it('is taken when the page is left and never half typed, and the open tab shows what is in it', async () => {
    const { page, plugin, titles } = await atSettings();
    page.type('Folder', 'Planner');
    assert.equal(plugin.config.folder, 'Focus');
    await page.leave();
    assert.equal(plugin.config.folder, 'Planner');
    assert.deepEqual(titles(), ['Tax']);
  });

  it('stays as it was while a timer runs or its win is on screen, and the person is told', async () => {
    mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-15T12:00:00') });
    const { page, plugin, run, session, titles } = await atSettings();
    for (const phase of ['running', 'won']) {
      mock.timers.tick(60_000);
      await run('Start, or I did it');
      assert.equal(session().getState().phase, phase);
      page.type('Folder', 'Planner');
      await page.leave();
      assert.equal(plugin.config.folder, 'Focus');
      assert.match(Notice.told.pop() ?? '', /The folder stays as it was/);
    }
    assert.deepEqual(titles(), ['Call mum']);
  });

  it('is still in its field when the page is drawn anew for another assistant', async () => {
    const { page } = await atSettings();
    page.type('Folder', 'Planner');
    Setting.named.get('Provider')?.type('openai');
    await settled();
    assert.equal(Setting.named.get('Folder')?.typed, 'Planner');
  });
});

describe('the assistant on the settings page', () => {
  const FIELDS = ['API key', 'Model', 'Server address'];
  const choose = async (provider: string) => {
    Setting.named.get('Provider')?.type(provider);
    await settled();
  };
  const shown = () => FIELDS.map((field) => Setting.named.get(field)?.typed);

  it('shows nothing that was typed for another provider, and shows it again on the way back', async () => {
    const { page } = await atSettings();
    await choose('local');
    page.type('API key', 'key-of-my-server');
    page.type('Model', 'my-model');
    page.type('Server address', 'http://localhost:1234/v1');
    await choose('anthropic');
    assert.deepEqual(shown().slice(0, 2), ['', '']);
    await choose('none');
    await choose('local');
    assert.deepEqual(shown(), ['key-of-my-server', 'my-model', 'http://localhost:1234/v1']);
  });

  it('saves a key for the provider it was typed for, though another device has chosen another since', async () => {
    const { page, plugin, told } = await atSettings();
    await choose('openai');
    told.data = { ai: { provider: 'anthropic', own: {} } };
    await plugin.onExternalSettingsChange();
    page.type('API key', 'key-of-openai');
    assert.deepEqual([chosenAi(plugin.config.ai).apiKey, plugin.config.ai.own.openai?.apiKey], ['', 'key-of-openai']);
  });
});

describe('another folder', () => {
  const ways: [string, (at: Awaited<ReturnType<typeof atSettings>>, folder: string) => Promise<void>][] = [
    ['typed on the settings page', async ({ page }, folder) => {
      page.type('Folder', folder);
      await page.leave();
    }],
    ['that came from another device', async ({ plugin, told }, folder) => {
      told.data = { folder };
      await plugin.onExternalSettingsChange();
      await settled();
    }],
  ];
  for (const [how, choose] of ways) {
    it(`${how} without any tasks begins anew, and the person is told once where the notes are`, async () => {
      const opened = await atSettings();
      await choose(opened, 'Elsewhere');
      assert.deepEqual(Notice.told, ['Focus begins anew in “Elsewhere”. Your notes are still in “Focus”.']);
    });

    it(`${how} is taken without a word when there are tasks in it`, async () => {
      const opened = await atSettings();
      await choose(opened, 'Planner');
      assert.deepEqual(Notice.told, []);
    });

    it(`${how} gets no words that could not be saved in the old one`, async () => {
      const opened = await atSettings();
      keepUnsaved(opened.session(), 'card Call mum', { title: 'Call Ana' });
      await choose(opened, 'Planner');
      assert.equal(takeUnsaved('card Call mum'), undefined);
    });
  }

  it('that is only the old one renamed still has the words that could not be saved', async () => {
    const { app, session } = await atSettings();
    keepUnsaved(session(), 'card Call mum', { title: 'Call Ana' });
    app.vault.renameFolder('Focus', 'Life');
    await settled();
    assert.deepEqual(takeUnsaved('card Call mum'), { title: 'Call Ana' });
  });

  it('is no news when there were no tasks in the old one either', async () => {
    const { plugin } = await loadPlugin({ 'Focus/island.md': '' });
    await plugin.chooseFolder('Elsewhere');
    assert.deepEqual(Notice.told, []);
  });
});

it('leaving the settings page takes nothing back that another device changed while it was open', async () => {
  const { page, plugin, told } = await atSettings();
  told.data = { folder: 'Planner', calendars: 'https://example.com/mine.ics' };
  await plugin.onExternalSettingsChange();
  await page.leave();
  assert.deepEqual([plugin.config.folder, plugin.config.calendars], ['Planner', 'https://example.com/mine.ics']);
});

describe('a time on the settings page', () => {
  for (const [field, which] of [['The day starts at', 'dayStart'], ['Hard stop', 'hardStop']] as const) {
    it(`is saved only when it can be read, and until then the line under the field says how to write it: ${field}`, async () => {
      const { plugin } = await atSettings();
      const row = Setting.named.get(field);
      for (const typed of ['5pm', '17.30', '1730', '']) {
        row?.type(typed);
        assert.equal(plugin.config[which], DEFAULT_SETTINGS[which]);
        assert.match(row?.desc ?? '', new RegExp(`Not a time yet. Write it as ${DEFAULT_SETTINGS[which]}`));
      }
      row?.type('09:15');
      assert.equal(plugin.config[which], '09:15');
      assert.doesNotMatch(row?.desc ?? '', /Not a time/);
    });
  }

  it('is pointed out at once when an older version saved one that cannot be read', async () => {
    const { page } = await loadPlugin({}, { hardStop: '5pm' });
    page.open();
    assert.match(Setting.named.get('Hard stop')?.desc ?? '', /Not a time yet/);
  });
});

describe('how long Start runs, on the settings page', () => {
  const typed: [string, string, number][] = [
    ['is taken as it is typed', '15', 15],
    ['is brought into range when it is too long', '200', 180],
    ['is five minutes again when it is none', '0', 5],
    ['is five minutes again once the field is empty', '', 5],
  ];
  for (const [what, text, minutes] of typed) {
    it(what, async () => {
      const { plugin, session } = await atSettings();
      await plugin.updateSettings((settings) => (settings.startMinutes = 30));
      const row = Setting.named.get('Start runs for');
      row?.type(text);
      assert.deepEqual([plugin.config.startMinutes, session().startMinutes], [minutes, minutes]);
      row?.leave();
      assert.equal(row?.typed, String(minutes));
    });
  }
});

describe('how long “Keep going” runs, on the settings page', () => {
  const typed: [string, string, number | null, string][] = [
    ['is taken as it is typed', '15', 15, '15'],
    ['is brought into range when it is too long', '200', 180, '180'],
    ['grows with the person when it is none', '0', null, ''],
    ['grows with the person once the field is empty', '', null, ''],
  ];
  for (const [what, text, minutes, shown] of typed) {
    it(what, async () => {
      const { plugin, session } = await atSettings();
      await plugin.updateSettings((settings) => (settings.keepGoingMinutes = 30));
      const row = Setting.named.get('Keep going runs for');
      row?.type(text);
      assert.deepEqual([plugin.config.keepGoingMinutes, session().keepGoingOffer], [minutes, minutes ?? 10]);
      row?.leave();
      assert.equal(row?.typed, shown);
    });
  }
});
