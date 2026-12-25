import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { describe, it } from 'node:test';

import type { App, TFile } from 'obsidian';

import { testEveryFiles } from '../store/everyfiles.ts';

// Outside Obsidian there is no such module. Of what it offers, only this is used while running.
const normalizePath = "export const normalizePath = (path) => path.replace(/[\\\\/]+/g, '/').replace(/^\\/|\\/$/g, '') || '/';";
registerHooks({
  resolve: (specifier, context, next) =>
    specifier === 'obsidian' ? { url: `data:text/javascript,${encodeURIComponent(normalizePath)}`, shortCircuit: true } : next(specifier, context),
});
const { VaultFiles } = await import('../../src/obsidian/vaultfiles.ts');

/** The part of a vault that Focus uses, made to behave as Obsidian 1.16 does. It is no proof of what Obsidian does. */
class StandInVault {
  readonly texts: Map<string, string>;
  readonly folders = new Set(['/']);
  readonly trashed: Array<[string, boolean]> = [];

  constructor(texts: Record<string, string> = {}) {
    this.texts = new Map(Object.entries(texts));
  }

  getMarkdownFiles = () => [...this.texts.keys()].filter((path) => path.endsWith('.md')).map((path) => ({ path }));
  getFileByPath = (path: string) => (this.texts.has(path) ? { path } : null);
  getFolderByPath = (path: string) => (this.folders.has(path) ? { path } : null);

  async read({ path }: TFile): Promise<string> {
    return this.texts.get(path) ?? '';
  }

  async process({ path }: TFile, change: (text: string) => string): Promise<string> {
    const text = change(this.texts.get(path) ?? '');
    this.texts.set(path, text);
    return text;
  }

  /** Looks whether the file is there, and only some time later writes it. */
  async create(path: string, text: string): Promise<void> {
    if (this.texts.has(path)) throw new Error('File already exists.');
    await new Promise((resolve) => setTimeout(resolve));
    if (!this.folders.has(path.slice(0, path.lastIndexOf('/')))) throw new Error('No such folder.');
    this.texts.set(path, text);
  }

  async createFolder(path: string): Promise<void> {
    if (this.folders.has(path)) throw new Error('Folder already exists.');
    this.folders.add(path);
  }

  async trash({ path }: TFile, system: boolean): Promise<void> {
    this.texts.delete(path);
    this.trashed.push([path, system]);
  }

  async delete({ path }: TFile): Promise<void> {
    this.texts.delete(path);
  }
}

function filesIn(vault: StandInVault, folder = 'Focus') {
  const renameFile = async ({ path }: TFile, to: string) => {
    if (vault.texts.has(to)) throw new Error('Destination file already exists!');
    vault.texts.set(to, vault.texts.get(path) ?? '');
    vault.texts.delete(path);
  };
  return new VaultFiles({ vault, fileManager: { renameFile } } as unknown as App, () => folder);
}

describe('VaultFiles, over a stand-in for Obsidian', () => {
  testEveryFiles((texts = {}) => filesIn(new StandInVault(Object.fromEntries(Object.entries(texts).map(([path, text]) => [`Focus/${path}`, text])))));

  it('keeps to its folder', async () => {
    const vault = new StandInVault({ 'tasks/a.md': 'outside', 'Focus/tasks/b.md': 'B', 'Focus2/tasks/c.md': 'outside' });
    const files = filesIn(vault);
    assert.deepEqual(await files.list('tasks'), ['tasks/b.md']);
    assert.equal(await files.read('tasks/a.md'), null);
  });

  it('knows a path by its place in the vault and in the folder', () => {
    for (const [folder, inFolder, inVault] of [
      ['Focus', 'tasks/a.md', 'Focus/tasks/a.md'],
      ['Me/Focus/', 'tasks/a.md', 'Me/Focus/tasks/a.md'],
      ['/', 'tasks/a.md', 'tasks/a.md'],
    ] as const) {
      const files = filesIn(new StandInVault(), folder);
      assert.equal(files.fullPath(inFolder), inVault);
      assert.equal(files.pathInFolder(inVault), inFolder);
    }
    assert.equal(filesIn(new StandInVault()).pathInFolder('Focus2/a.md'), null);
  });

  it('trashes into the vault’s own trash, never the system’s', async () => {
    const vault = new StandInVault({ 'Focus/a.md': 'A' });
    await filesIn(vault).trash('a.md');
    assert.deepEqual(vault.trashed, [['Focus/a.md', false]]);
  });

  it('changes a file that sync brought while it was being made, and does not write over it', async () => {
    const vault = new StandInVault();
    const { createFolder } = vault;
    vault.createFolder = async (path) => {
      vault.texts.set('Focus/log/2026-12.md', 'From the phone.\n');
      return createFolder.call(vault, path);
    };
    assert.equal(await filesIn(vault).change('log/2026-12.md', (text) => `${text ?? ''}Mine.\n`), 'From the phone.\nMine.\n');
  });
});
