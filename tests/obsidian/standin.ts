/** A small stand-in for Obsidian: its module (`obsidian.ts`), a vault, and tabs. */

import { registerHooks } from 'node:module';
import { posix } from 'node:path';

import type { TFile } from 'obsidian';

import { ResizeObserver, TestPage } from '../ui/page.ts';
import { Events, createDiv, createFragment } from './obsidian.ts';
import type { ItemView, Plugin } from './obsidian.ts';

// Outside Obsidian there is no module of that name, and Node does not read TSX.
registerHooks({
  resolve: (specifier, context, next) => {
    if (specifier === 'obsidian') return { url: new URL('./obsidian.ts', import.meta.url).href, shortCircuit: true };
    if (specifier.endsWith('/App.tsx')) return { url: new URL('./screens.ts', import.meta.url).href, shortCircuit: true };
    return next(specifier, context);
  },
});
Object.assign(globalThis, { window: globalThis, createDiv, createFragment, ResizeObserver });

/** The part of a vault that Focus uses, made to behave as Obsidian 1.16 does. It is no proof of what Obsidian does. */
export class StandInVault extends Events {
  readonly texts: Map<string, string>;
  readonly folders = new Set(['/']);
  readonly trashed: Array<[string, boolean]> = [];
  /** False until Obsidian has looked through the vault, which it does only once the plugins are loaded. */
  isOpen = true;
  /** Obsidian hands out the same object for a file as long as the file is there, whatever it is called. */
  private readonly files = new Map<string, { path: string }>();

  /** The files on the disk, which can be reached from the first. */
  readonly adapter = {
    exists: async (path: string) => this.texts.has(path),
    read: async (path: string) => this.texts.get(path) ?? '',
    /** Writes nothing when the text stays the same. */
    process: async (path: string, change: (text: string) => string) => {
      const before = this.texts.get(path) ?? '';
      const text = change(before);
      if (text !== before) this.texts.set(path, text);
      return text;
    },
  };

  constructor(texts: Record<string, string> = {}) {
    super();
    this.texts = new Map(Object.entries(texts));
  }

  getMarkdownFiles = () => [...this.texts.keys()].filter((path) => this.isOpen && path.endsWith('.md')).map((path) => this.fileAt(path));
  getFileByPath = (path: string) => (this.isOpen && this.texts.has(path) ? this.fileAt(path) : null);
  getFolderByPath = (path: string) => (this.folders.has(path) ? { path } : null);

  async read({ path }: TFile): Promise<string> {
    return this.texts.get(path) ?? '';
  }

  /** Writes nothing, and says nothing, when the text stays the same. */
  async process(file: TFile, change: (text: string) => string): Promise<string> {
    const before = this.texts.get(file.path) ?? '';
    const text = change(before);
    if (text === before) return text;
    this.texts.set(file.path, text);
    this.trigger('modify', file);
    return text;
  }

  /** Looks whether the file is there, and only some time later writes it. */
  async create(path: string, text: string): Promise<void> {
    if (this.texts.has(path)) throw new Error('File already exists.');
    await new Promise((resolve) => setImmediate(resolve));
    if (!this.folders.has(path.slice(0, path.lastIndexOf('/')))) throw new Error('No such folder.');
    this.texts.set(path, text);
    this.trigger('create', this.fileAt(path));
  }

  async createFolder(path: string): Promise<void> {
    if (this.folders.has(path)) throw new Error('Folder already exists.');
    this.folders.add(path);
  }

  async rename(file: TFile, to: string): Promise<void> {
    if (this.texts.has(to)) throw new Error('Destination file already exists!');
    const from = file.path;
    this.texts.set(to, this.texts.get(from) ?? '');
    this.texts.delete(from);
    this.files.delete(from);
    this.files.set(to, file);
    file.path = to;
    this.trigger('rename', file, from);
  }

  /** Tells of the folder first and of each file in it after that, which is the harder order. Which one Obsidian keeps is not known. */
  renameFolder(from: string, to: string): void {
    this.trigger('rename', { path: to }, from);
    const inside = [...this.texts.keys()].filter((path) => path.startsWith(`${from}/`));
    for (const path of inside) void this.rename(this.fileAt(path) as TFile, to + path.slice(from.length));
  }

  async trash(file: TFile, system: boolean): Promise<void> {
    this.trashed.push([file.path, system]);
    await this.delete(file);
  }

  async delete(file: TFile): Promise<void> {
    this.texts.delete(file.path);
    this.files.delete(file.path);
    this.trigger('delete', file);
  }

  private fileAt(path: string): { path: string } {
    const file = this.files.get(path) ?? { path };
    this.files.set(path, file);
    return file;
  }
}

/** A tab, with a view of the plugin or a file in it. */
class StandInLeaf {
  view: ItemView | null = null;
  file: string | null = null;
  readonly app: StandInApp;

  constructor(app: StandInApp) {
    this.app = app;
  }

  async setViewState(): Promise<void> {
    this.view = this.app.plugin?.makeView?.(this) ?? null;
    await this.view?.onOpen();
  }

  async openFile({ path }: TFile): Promise<void> {
    this.file = path;
  }
}

class StandInWorkspace extends Events {
  leaves: StandInLeaf[] = [];
  private readonly app: StandInApp;

  constructor(app: StandInApp) {
    super();
    this.app = app;
  }

  getLeavesOfType = () => this.leaves.filter(({ view }) => view !== null);
  getActiveViewOfType = () => null;
  revealLeaf = async () => undefined;

  getLeaf(): StandInLeaf {
    const leaf = new StandInLeaf(this.app);
    this.leaves.push(leaf);
    return leaf;
  }
}

export class StandInApp {
  readonly vault: StandInVault;
  readonly workspace = new StandInWorkspace(this);
  readonly page = new TestPage();
  plugin: Plugin | null = null;
  /** The window of settings. No part of Obsidian's public API, so there may be none. */
  setting?: { open(): void; openTabById(id: string): unknown };
  /** Settles when the person answers whether to update the links to a note that was moved. */
  linksAnswered: Promise<void> = Promise.resolve();
  readonly metadataCache = {
    /** The first note that has this path or this name. */
    getFirstLinkpathDest: (link: string, from: string) => {
      const path = link.startsWith('../') ? posix.join(posix.dirname(from), link) : link;
      const found = this.vault.getMarkdownFiles().find((file) => `/${file.path}`.endsWith(`/${path}.md`));
      return found ?? null;
    },
  };
  readonly fileManager = {
    renameFile: async (file: TFile, to: string) => {
      await this.vault.rename(file, to);
      await this.linksAnswered;
    },
  };

  /** What plugins keep on this device, which outlasts a restart. */
  readonly device: Map<string, unknown>;

  constructor(texts: Record<string, string> = {}, device = new Map<string, unknown>()) {
    this.vault = new StandInVault(texts);
    this.device = device;
    Object.assign(globalThis, { document: this.page });
  }

  loadLocalStorage = (key: string) => this.device.get(key) ?? null;

  saveLocalStorage(key: string, data: unknown): void {
    if (data === null) this.device.delete(key);
    else this.device.set(key, data);
  }
}
