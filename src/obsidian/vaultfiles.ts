import { normalizePath } from 'obsidian';
import type { App, PluginManifest, TFile } from 'obsidian';

import type { Files } from '../store/files.ts';
import { HalfWritten } from '../store/halfwritten.ts';
import type { Writings } from '../store/halfwritten.ts';

/** The Focus folder of an Obsidian vault. */
export class VaultFiles implements Files {
  private readonly app: App;
  private readonly folder: () => string;
  private lastChange: Promise<unknown> = Promise.resolve();

  /** `folder` is read on every use, so changing it in settings takes effect at once. */
  constructor(app: App, folder: () => string) {
    this.app = app;
    this.folder = folder;
  }

  /** The vault path of a path inside the folder. */
  fullPath(path: string): string {
    return normalizePath(`${this.folder()}/${path}`);
  }

  /** The path inside the folder of a vault path; null when it is not in the folder. */
  pathInFolder(vaultPath: string): string | null {
    const folder = normalizePath(this.folder());
    const start = folder === '/' ? '' : `${folder}/`;
    return vaultPath.startsWith(start) ? vaultPath.slice(start.length) : null;
  }

  async list(folder: string): Promise<string[]> {
    const paths = this.app.vault.getMarkdownFiles().flatMap((file) => this.pathInFolder(file.path) ?? []);
    return paths.filter((path) => path.startsWith(`${folder}/`)).sort();
  }

  /** Obsidian learns only a while later of a file that another app has made, such as a shortcut. So one it does not know is looked for on the disk. */
  async read(path: string): Promise<string | null> {
    const { vault } = this.app;
    const file = this.file(path);
    if (file !== null) return vault.read(file);
    const onDisk = this.fullPath(path);
    return (await vault.adapter.exists(onDisk)) ? vault.adapter.read(onDisk) : null;
  }

  /**
   * Obsidian makes a new file in two steps, first looking whether it is there. So our own changes
   * take turns, or two at once could both find nothing and the second would write over the first.
   */
  change(path: string, change: (text: string | null) => string | null): Promise<string | null> {
    const turn = this.lastChange.then(() => this.changeNow(path, change));
    this.lastChange = turn.catch(() => undefined);
    return turn;
  }

  /**
   * Obsidian's own rename, because that keeps the links to the note pointing at it. Once the note is
   * moved it may ask the person whether to update them, and only the links wait for that answer.
   */
  async move(from: string, to: string): Promise<boolean> {
    const file = this.file(from);
    if (file === null || this.file(to) !== null) return false;
    await this.makeFolderOf(to);
    const { vault, fileManager } = this.app;
    await new Promise<void>((resolve, reject) => {
      const listening = vault.on('rename', (renamed) => renamed === file && resolve());
      const settled = fileManager.renameFile(file, this.fullPath(to)).then(resolve, reject);
      void settled.then(() => vault.offref(listening));
    });
    return true;
  }

  /** The vault's own `.trash` folder, whatever the person chose for deleted files, so it can always be brought back. */
  async trash(path: string): Promise<boolean> {
    const file = this.file(path);
    if (file !== null) await this.app.vault.trash(file, false);
    return file !== null;
  }

  async remove(path: string): Promise<void> {
    const file = this.file(path);
    if (file !== null) await this.app.vault.delete(file);
  }

  private file(path: string): TFile | null {
    return this.app.vault.getFileByPath(this.fullPath(path));
  }

  private async changeNow(path: string, change: (text: string | null) => string | null): Promise<string | null> {
    const file = this.file(path);
    if (file !== null) return this.app.vault.process(file, (text) => change(text) ?? text);
    const text = change(null);
    if (text === null) return null;
    await this.makeFolderOf(path);
    try {
      await this.app.vault.create(this.fullPath(path), text);
      return text;
    } catch (error) {
      // Sync may have brought the file just now; then it is changed like any other.
      if (this.file(path) === null) throw error;
      return this.changeNow(path, change);
    }
  }

  private async makeFolderOf(path: string): Promise<void> {
    const folder = this.fullPath(path).split('/').slice(0, -1).join('/');
    if (this.app.vault.getFolderByPath(folder) !== null) return;
    // Another device may make the same folder through sync at the same moment, and that is fine.
    await this.app.vault.createFolder(folder).catch(() => undefined);
  }
}

/**
 * The same files, with a copy on this device of whatever is being written, as Obsidian can end in the middle of that.
 * What was cut off the last time is written first, straight to the disk: a plugin loads before the vault is looked through.
 */
export async function guardedFiles(app: App, files: VaultFiles, { id }: PluginManifest): Promise<Files> {
  const name = `${id}-half-written`;
  const { adapter } = app.vault;
  const halfWritten = new HalfWritten(app.loadLocalStorage(name) as Writings | null, (writings) => app.saveLocalStorage(name, writings));
  await halfWritten.finish({
    change: async (path, change) => ((await adapter.exists(path)) ? adapter.process(path, (text) => change(text) ?? text) : null),
  });
  return halfWritten.guarded(files, (path) => files.fullPath(path));
}
