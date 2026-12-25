import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Modal, Setting } from './obsidian.ts';
import { loadPlugin, settled } from './plugin.ts';
import type { StandInApp } from './standin.ts';

describe('a caught thought', () => {
  it('becomes a task, with a tab open or without', async () => {
    const { run, app } = await loadPlugin();
    for (const thought of ['Call mum', 'Water the plants']) {
      await run('Catch a thought');
      Setting.last.type(thought);
      await Setting.last.press();
      assert.equal(Modal.open.length, 0);
      assert.ok(app.vault.texts.has(`Focus/tasks/${thought}.md`));
      await run('Open');
    }
  });

  it('is one task, however often Save is pressed', async () => {
    const { run, app } = await loadPlugin();
    await run('Catch a thought');
    Setting.last.type('Call mum');
    await Promise.all([Setting.last.press(), Setting.last.press()]);
    assert.deepEqual([...app.vault.texts.keys()], ['Focus/tasks/Call mum.md']);
  });

  it('is confirmed on the screen of an open tab', async () => {
    const { run, session } = await loadPlugin();
    await run('Open');
    await run('Catch a thought');
    Setting.last.type('Call mum');
    await Setting.last.press();
    assert.equal(session().getState().status, 'Your first card');
  });

  it('stays in the box, which says why, when it could not be saved', async () => {
    const { run, app } = await loadPlugin();
    const { create } = app.vault;
    app.vault.create = async () => Promise.reject(new Error('The disk is full.'));
    await run('Catch a thought');
    Setting.last.type('Call mum');
    await Setting.last.press();
    assert.equal(Modal.open.length, 1);
    assert.match(Setting.last.desc, /could not be saved/);
    assert.equal(Setting.last.typed, 'Call mum');

    app.vault.create = create;
    await Setting.last.press();
    assert.equal(Modal.open.length, 0);
    assert.ok(app.vault.texts.has('Focus/tasks/Call mum.md'));
  });

  const failures: [string, (app: StandInApp) => void][] = [
    ['it could not be saved', ({ vault }) => (vault.create = () => Promise.reject(new Error('The disk is full.')))],
    ['the tab did not open', ({ workspace }) => (workspace.revealLeaf = () => Promise.reject(new Error('There is no such tab.')))],
  ];
  for (const [why, fail] of failures) {
    it(`that came with an address is in the box when ${why}`, async () => {
      const { openAddress, app } = await loadPlugin();
      fail(app);
      await openAddress({ capture: 'Call mum' });
      assert.equal(Modal.open.length, 1);
      assert.equal(Setting.last.typed, 'Call mum');
    });
  }

  it('that came with an address is kept on the device until it is saved, however long the tab takes to open', async () => {
    const { openAddress, app } = await loadPlugin();
    app.workspace.revealLeaf = () => new Promise(() => undefined);
    await openAddress({ capture: 'Call mum' });
    assert.deepEqual([...app.device.values()], ['Call mum']);
  });
});

describe('a half typed thought', () => {
  /** Types in the box, and closes it. */
  async function typeAndClose(run: (command: string) => Promise<void>, text: string): Promise<void> {
    await run('Catch a thought');
    Setting.last.type(text);
    Modal.open[0]?.close();
    await settled();
  }

  it('is in the next box, which says that it is not saved yet, and on the screen of an open tab', async () => {
    const { run, session } = await loadPlugin();
    await run('Open');
    await typeAndClose(run, 'Call mu');
    assert.equal(session().getState().draft, 'Call mu');
    session().setDraft('Call mum');
    await run('Catch a thought');
    assert.equal(Setting.last.typed, 'Call mum');
    assert.match(Setting.last.desc, /not saved yet/);
  });

  it('is still there when Obsidian is started again, and becomes no task by itself', async () => {
    const before = await loadPlugin();
    await typeAndClose(before.run, 'Call mu');
    const { run, session, app } = await loadPlugin({}, {}, before.app.device);
    await run('Open');
    assert.equal(session().getState().draft, 'Call mu');
    assert.equal(app.vault.texts.has('Focus/tasks/Call mu.md'), false);
  });

  it('is gone from the device once it is saved, also when the box was closed meanwhile', async () => {
    const { run, app } = await loadPlugin();
    await run('Catch a thought');
    Setting.last.type('Call mum');
    const saving = Setting.last.press();
    Modal.open[0]?.close();
    await saving;
    assert.ok(app.vault.texts.has('Focus/tasks/Call mum.md'));
    assert.equal(app.device.size, 0);
  });

  it('stands beside one that could not be saved', async () => {
    const { run, openAddress, app } = await loadPlugin();
    await typeAndClose(run, 'Water the pl');
    app.vault.create = async () => Promise.reject(new Error('The disk is full.'));
    await openAddress({ capture: 'Call mum' });
    assert.equal(Setting.last.typed, 'Call mum · Water the pl');
  });
});
