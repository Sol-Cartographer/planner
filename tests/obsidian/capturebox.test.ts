import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Modal, Setting } from './obsidian.ts';
import { loadPlugin, settled } from './plugin.ts';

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

    app.vault.create = create;
    await Setting.last.press();
    assert.equal(Modal.open.length, 0);
    assert.ok(app.vault.texts.has('Focus/tasks/Call mum.md'));
  });

  it('is in the next box when this one was closed before it was saved', async () => {
    const { run } = await loadPlugin();
    await run('Catch a thought');
    Setting.last.type('Call mum');
    Modal.open[0]?.close();
    await settled();
    await run('Catch a thought');
    assert.equal(Setting.last.typed, 'Call mum');
    assert.match(Setting.last.desc, /not saved yet/);
  });

  it('is still kept when another could not be saved after it', async () => {
    const { run, openAddress, app } = await loadPlugin();
    app.vault.create = async () => Promise.reject(new Error('The disk is full.'));
    const close = async () => {
      Modal.open[0]?.close();
      await settled();
    };
    await run('Catch a thought');
    Setting.last.type('Call mum');
    await close();
    await openAddress({ capture: 'Water the plants' });
    await close();

    const kept: string[] = [];
    for (let box = 0; box < 2; box += 1) {
      await run('Catch a thought');
      kept.push(Setting.last.typed);
      Setting.last.type('');
      await close();
    }
    assert.deepEqual(kept, ['Water the plants', 'Call mum']);
  });

  it('is not handed to the next box once it was saved, also when this one was closed meanwhile', async () => {
    const { run } = await loadPlugin();
    await run('Catch a thought');
    Setting.last.type('Call mum');
    const saving = Setting.last.press();
    Modal.open[0]?.close();
    await saving;
    await run('Catch a thought');
    assert.equal(Setting.last.typed, '');
  });

  it('is not lost when it came with an address and could not be saved', async () => {
    const { openAddress, app } = await loadPlugin();
    app.vault.create = async () => Promise.reject(new Error('The disk is full.'));
    await openAddress({ capture: 'Call mum' });
    assert.equal(Modal.open.length, 1);
    assert.equal(Setting.last.typed, 'Call mum');
  });
});
