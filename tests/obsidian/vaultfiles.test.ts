import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { App } from 'obsidian';

import { testEveryFiles } from '../store/everyfiles.ts';
import { StandInApp } from './standin.ts';

const { VaultFiles } = await import('../../src/obsidian/vaultfiles.ts');

function filesOf(app: StandInApp, folder = 'Focus') {
  return new VaultFiles(app as unknown as App, () => folder);
}

describe('VaultFiles, over a stand-in for Obsidian', () => {
  testEveryFiles((texts = {}) => filesOf(new StandInApp(Object.fromEntries(Object.entries(texts).map(([path, text]) => [`Focus/${path}`, text])))));

  it('keeps to its folder', async () => {
    const files = filesOf(new StandInApp({ 'tasks/a.md': 'outside', 'Focus/tasks/b.md': 'B', 'Focus2/tasks/c.md': 'outside' }));
    assert.deepEqual(await files.list('tasks'), ['tasks/b.md']);
    assert.equal(await files.read('tasks/a.md'), null);
  });

  it('knows a path by its place in the vault and in the folder', () => {
    for (const [folder, inFolder, inVault] of [
      ['Focus', 'tasks/a.md', 'Focus/tasks/a.md'],
      ['Me/Focus/', 'tasks/a.md', 'Me/Focus/tasks/a.md'],
      ['/', 'tasks/a.md', 'tasks/a.md'],
    ] as const) {
      const files = filesOf(new StandInApp(), folder);
      assert.equal(files.fullPath(inFolder), inVault);
      assert.equal(files.pathInFolder(inVault), inFolder);
    }
    assert.equal(filesOf(new StandInApp()).pathInFolder('Focus2/a.md'), null);
  });

  it('reads a file that Obsidian does not know of yet, as right after a shortcut has made it', async () => {
    const app = new StandInApp({ 'Focus/rings-set.json': '{}' });
    app.vault.getFileByPath = () => null;
    assert.equal(await filesOf(app).read('rings-set.json'), '{}');
  });

  it('trashes into the vault’s own trash, never the system’s', async () => {
    const app = new StandInApp({ 'Focus/a.md': 'A' });
    await filesOf(app).trash('a.md');
    assert.deepEqual(app.vault.trashed, [['Focus/a.md', false]]);
  });

  it('changes a file that sync brought while it was being made, and does not write over it', async () => {
    const app = new StandInApp();
    const { vault } = app;
    const { createFolder } = vault;
    vault.createFolder = async (path) => {
      vault.texts.set('Focus/log/2026-12.md', 'From the phone.\n');
      return createFolder.call(vault, path);
    };
    assert.equal(await filesOf(app).change('log/2026-12.md', (text) => `${text ?? ''}Mine.\n`), 'From the phone.\nMine.\n');
  });

  it('has moved a note before the person says what is to happen to the links', async () => {
    const app = new StandInApp({ 'Focus/tasks/a.md': 'A' });
    app.linksAnswered = new Promise(() => undefined);
    assert.equal(await filesOf(app).move('tasks/a.md', 'archive/a.md'), true);
    assert.equal(app.vault.texts.get('Focus/archive/a.md'), 'A');
  });

  it('says so when Obsidian could not move a note', async () => {
    const app = new StandInApp({ 'Focus/tasks/a.md': 'A' });
    app.vault.rename = async () => {
      throw new Error('The file is locked.');
    };
    await assert.rejects(filesOf(app).move('tasks/a.md', 'archive/a.md'), /locked/);
    assert.equal(app.vault.refs.length, 0);
  });
});
