import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { DEFAULT_SETTINGS } from '../src/settings.ts';
import type { PartsLook, Settings } from '../src/settings.ts';
import { Notice } from './obsidian/obsidian.ts';
import { loadPlugin, settled } from './obsidian/plugin.ts';
import type { StandInApp } from './obsidian/standin.ts';

const NOW = new Date('2026-12-15T13:59:40');
const ONE_TASK = { 'Focus/tasks/Call mum.md': '' };
const START = 'Start, or I did it';
const CARD_COMMANDS = [START, 'Already done', 'Not today', "I'm stuck", 'Break it up'];

const without = (part: keyof PartsLook): Partial<Settings> => ({
  look: { ...DEFAULT_SETTINGS.look, parts: { ...DEFAULT_SETTINGS.look.parts, [part]: false } },
});

describe('the commands', () => {
  it('come without hotkeys, which are the person’s to give', async () => {
    const { told } = await loadPlugin();
    assert.ok(told.commands.every(({ hotkeys }) => hotkeys === undefined));
  });

  it('open the tab on the screen they name', async () => {
    const { run, session } = await loadPlugin();
    for (const [name, mode] of [['Open the day', 'day'], ['Open Full', 'full'], ['Open Calm', 'calm']] as const) {
      await run(name);
      assert.equal(session().getState().mode, mode);
    }
  });

  it('offer what is done to a card only while an open tab has one', async () => {
    const { run, isOffered } = await loadPlugin(ONE_TASK);
    assert.deepEqual(CARD_COMMANDS.filter(isOffered), []);
    await run('Open');
    assert.deepEqual(CARD_COMMANDS.filter(isOffered), CARD_COMMANDS);
    await run('Not today');
    assert.deepEqual(CARD_COMMANDS.filter(isOffered), []);
  });

  it('bring the card on screen before they do something to it', async () => {
    const { run, session } = await loadPlugin(ONE_TASK);
    await run('Open Full');
    await run(START);
    const { mode, phase } = session().getState();
    assert.deepEqual([mode, phase], ['calm', 'running']);
  });

  it('mean what they meant when they were pressed, however long the tab takes to come forward', async () => {
    mock.timers.enable({ apis: ['Date'], now: NOW });
    const { run, app, session } = await loadPlugin(ONE_TASK);
    await run('Open');
    const arrivals: Array<() => void> = [];
    app.workspace.revealLeaf = () => new Promise((resolve) => arrivals.push(() => resolve(undefined)));
    await run(START);
    await run(START);
    for (const arrive of arrivals) {
      arrive();
      await settled();
      mock.timers.tick(60_000);
    }
    assert.equal(session().getState().phase, 'running');
  });

  it('offer to read the notes again only while the open tab would do it', async () => {
    mock.timers.enable({ apis: ['Date'], now: NOW });
    const { run, isOffered } = await loadPlugin(ONE_TASK);
    const offered = [isOffered('Reload from notes')];
    // The last two are Start and then its end, which leave a timer and a win on screen.
    for (const name of ['Open', START, START]) {
      await run(name);
      offered.push(isOffered('Reload from notes'));
      mock.timers.tick(60_000);
    }
    assert.deepEqual(offered, [false, true, false, false]);
  });

  it('leave out what the person has switched off', async () => {
    const withoutDay = await loadPlugin(ONE_TASK, without('day'));
    assert.equal(withoutDay.isOffered('Open the day'), false);
    assert.equal(withoutDay.isOffered('Plan this card'), false);
    const withoutMinis = await loadPlugin(ONE_TASK, without('minis'));
    await withoutMinis.run('Open');
    assert.equal(withoutMinis.isOffered('Break it up'), false);
  });

  it('plan the card on screen, or say that there is none', async () => {
    const { run, session } = await loadPlugin(ONE_TASK);
    await run('Plan this card');
    const { sheet, subject } = session().getState();
    assert.deepEqual([sheet, subject], ['plan', 'Call mum']);

    const empty = await loadPlugin();
    await empty.run('Plan this card');
    assert.equal(empty.session().getState().sheet, null);
    assert.equal(Notice.told.length, 1);
  });

  it('make a table of the tasks once, and open it', async () => {
    const { run, app } = await loadPlugin();
    await run('Make a table of my tasks');
    assert.match(app.vault.texts.get('Focus/Tasks.base') ?? '', /type: table/);
    assert.equal(app.workspace.leaves[0]?.file, 'Focus/Tasks.base');

    app.vault.texts.set('Focus/Tasks.base', 'as the person made it');
    await run('Make a table of my tasks');
    assert.equal(app.vault.texts.get('Focus/Tasks.base'), 'as the person made it');
  });

  it('call the folder tidy, but not when no tab came to look into it', async () => {
    const tidy = await loadPlugin();
    await tidy.run('Tidy the Focus folder');
    const unseen = await loadPlugin();
    unseen.told.makeView = null;
    await unseen.run('Tidy the Focus folder');
    assert.deepEqual(Notice.told, ['The Focus folder is already tidy.']);
  });
});

describe('the only block in the plan', () => {
  it('can be taken off, and put back with Undo', async () => {
    const { run, session } = await loadPlugin(ONE_TASK);
    await run('Open');
    const focus = session();
    const block = { day: focus.getState().today, time: '12:00', minutes: 30, taskId: 'Call mum' };
    await focus.day.plan('Call mum', block);
    await focus.day.removeBlock(block);
    const left = focus.getState().blocks;
    await focus.undo();
    assert.deepEqual([left, focus.getState().blocks], [[], [block]]);
  });
});

describe('a line sent to Focus', () => {
  const editor = { getSelection: () => '', getCursor: () => ({ line: 0 }), getLine: () => '- [ ] Call mum' };

  it('becomes a task that knows its note, and the person is told whether it was saved', async () => {
    const { told, app } = await loadPlugin();
    const send = async () => {
      told.commands.find(({ name }) => name === 'Send this line to Focus')?.editorCallback?.(editor, { file: { path: 'Diary/Monday.md' } });
      await settled();
      return Notice.told.at(-1);
    };
    assert.equal(await send(), 'Saved to Focus: Call mum');
    assert.match(app.vault.texts.get('Focus/tasks/Call mum.md') ?? '', /\[\[Diary\/Monday\.md\]\]/);

    app.vault.create = async () => Promise.reject(new Error('The disk is full.'));
    assert.match((await send()) ?? '', /could not be saved/);
  });
});

describe('obsidian://focus', () => {
  for (const [what, parameters, mode] of [
    ['opens Focus as it always does', {}, 'calm'],
    ['opens the Day screen when it is asked for', { screen: 'day' }, 'day'],
    ['ignores a screen it does not know', { screen: 'night' }, 'calm'],
    ['opens Focus from something that rang', { ring: '1f3a9c07' }, 'calm'],
  ] as const) {
    it(what, async () => {
      const { openAddress, session } = await loadPlugin();
      await openAddress(parameters);
      assert.equal(session().getState().mode, mode);
    });
  }

  it('catches a thought that it carries, and leads back to the step while a timer runs', async () => {
    const { run, openAddress, session } = await loadPlugin(ONE_TASK);
    await run('Open');
    await run(START);
    await openAddress({ capture: 'Buy stamps' });
    const { tasks, thoughtsKept } = session().getState();
    assert.deepEqual([tasks.at(-1)?.title, thoughtsKept], ['Buy stamps', 1]);
  });
});

describe('the settings', () => {
  it('are taken over from another device, and the open tab follows', async () => {
    const { plugin, told, run, session } = await loadPlugin(ONE_TASK);
    await run('Open');
    told.data = { ...without('island'), calendars: 'https://example.com/mine.ics' };
    await plugin.onExternalSettingsChange();
    assert.equal(session().getState().look.parts.island, false);
    await plugin.updateSettings((settings) => (settings.hardStop = '18:00'));
    assert.equal((told.data as Settings).calendars, 'https://example.com/mine.ics');
  });

  it('bring the notes of another folder into the open tab when that was chosen on another device', async () => {
    const { plugin, told, run, session } = await loadPlugin({ ...ONE_TASK, 'Planner/tasks/Tax.md': '' });
    await run('Open');
    told.data = { folder: 'Planner' };
    await plugin.onExternalSettingsChange();
    await settled();
    assert.equal(session().card?.task.title, 'Tax');
  });

  it('follow the Focus folder when it is renamed or moved, and so does the table of tasks', async () => {
    const { app, plugin, told, run } = await loadPlugin({ 'Diary/Monday.md': '' });
    await run('Make a table of my tasks');
    app.vault.renameFolder('Focus', 'Life/Planner');
    app.vault.renameFolder('Diary', 'Old diary');
    await settled();
    assert.equal(plugin.config.folder, 'Life/Planner');
    assert.equal((told.data as Settings).folder, 'Life/Planner');
    assert.match(app.vault.texts.get('Life/Planner/Tasks.base') ?? '', /file\.inFolder\("Life\/Planner\/tasks"\)/);
  });
});

describe('quitting Obsidian', () => {
  const SLOW_MS = 120;
  const slowly = <T>(save: () => Promise<T>) => new Promise((resolve) => setTimeout(resolve, SLOW_MS)).then(save);

  /** Tells the plugin as Obsidian does, and waits as it does before it is gone. */
  function quit(app: StandInApp): Promise<unknown> {
    const waitedFor: Array<Promise<unknown>> = [];
    app.workspace.trigger('quit', { addPromise: (promise: Promise<unknown>) => waitedFor.push(promise) });
    return Promise.all(waitedFor);
  }

  it('waits until what is typed on an open tab is in its note', async () => {
    const { run, app, session } = await loadPlugin(ONE_TASK);
    await run('Open');
    session().onLeaving(() => void session().minis.add('Call mum', ['Find the number']));
    const { process } = app.vault;
    app.vault.process = (file, change) => slowly(() => process.call(app.vault, file, change));
    await quit(app);
    assert.match(app.vault.texts.get('Focus/tasks/Call mum.md') ?? '', /- \[ \] Find the number/);
  });

  it('has a note written at the next start when it ended in the middle of that, whatever folder is set by then', async () => {
    const { app, run, session } = await loadPlugin({ 'Focus/tasks/Call mum.md': 'Her number is 030 5550199.\n\n- [ ] Sit down\n' });
    await run('Open');
    const { texts } = app.vault;
    app.vault.process = ({ path }, change) => {
      change(texts.get(path) ?? '');
      texts.set(path, '');
      return new Promise(() => undefined);
    };
    void session().minis.add('Call mum', ['Find the number']);
    await settled();

    const next = await loadPlugin(Object.fromEntries(texts), { folder: 'Planner' }, app.device);
    assert.match(next.app.vault.texts.get('Focus/tasks/Call mum.md') ?? '', /Her number is 030 5550199\.[^]*- \[ \] Find the number/);
  });

  it('waits for the settings too', async () => {
    const { app, plugin, told } = await loadPlugin();
    const { saveData } = told;
    told.saveData = (data) => slowly(() => saveData.call(told, data));
    void plugin.updateSettings((settings) => (settings.hardStop = '18:00'));
    await quit(app);
    assert.equal((told.data as Settings).hardStop, '18:00');
  });
});
