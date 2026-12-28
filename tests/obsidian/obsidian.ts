/** What Focus uses of the `obsidian` module, doing only what the tests need. What Obsidian really does is not proven by it. */

import type { Place, TestPage } from '../ui/page.ts';

type Callback = (...args: never[]) => unknown;

export interface EventRef {
  name: string;
  callback: Callback;
}

export class Events {
  refs: EventRef[] = [];

  on(name: string, callback: Callback): EventRef {
    const ref = { name, callback };
    this.refs.push(ref);
    return ref;
  }

  offref(ref: EventRef): void {
    this.refs = this.refs.filter((other) => other !== ref);
  }

  trigger(name: string, ...args: unknown[]): void {
    for (const ref of this.refs) if (ref.name === name) ref.callback(...(args as never[]));
  }
}

interface AppLike {
  vault: Events;
  workspace: Events;
  /** The page of the main window. */
  page: TestPage;
}

class Component {
  readonly app: AppLike;
  private readonly refs: EventRef[] = [];
  private readonly intervals: Array<ReturnType<typeof setInterval>> = [];
  private readonly stops: Array<() => void> = [];

  constructor(app: AppLike) {
    this.app = app;
  }

  register(stop: () => void): void {
    this.stops.push(stop);
  }

  registerEvent(ref: EventRef): void {
    this.refs.push(ref);
  }

  registerInterval(id: ReturnType<typeof setInterval>): void {
    this.intervals.push(id);
  }

  registerDomEvent(target: EventTarget, type: string, listener: () => void): void {
    target.addEventListener(type, listener);
    this.stops.push(() => target.removeEventListener(type, listener));
  }

  unload(): void {
    this.stops.forEach((stop) => stop());
    this.intervals.forEach(clearInterval);
    for (const ref of this.refs) {
      this.app.vault.offref(ref);
      this.app.workspace.offref(ref);
    }
  }
}

export interface Command {
  id: string;
  name: string;
  hotkeys?: unknown;
  callback?: () => void;
  checkCallback?: (checking: boolean) => boolean;
  editorCallback?: (editor: unknown, context: unknown) => void;
}

interface Leaf {
  app: AppLike;
}

export class Plugin extends Component {
  readonly manifest: unknown;
  readonly commands: Command[] = [];
  /** What each `obsidian://` address does. */
  readonly addresses = new Map<string, (parameters: Record<string, string>) => void>();
  readonly settingTabs: PluginSettingTab[] = [];
  makeView: ((leaf: Leaf) => ItemView) | null = null;
  data: unknown = null;

  constructor(app: AppLike, manifest: unknown) {
    super(app);
    this.manifest = manifest;
  }

  async loadData(): Promise<unknown> {
    return this.data;
  }

  async saveData(data: unknown): Promise<void> {
    this.data = structuredClone(data);
  }

  addCommand(command: Command): void {
    this.commands.push(command);
  }

  addRibbonIcon(): void {}

  addSettingTab(tab: PluginSettingTab): void {
    this.settingTabs.push(tab);
  }

  registerView(_type: string, makeView: (leaf: Leaf) => ItemView): void {
    this.makeView = makeView;
  }

  registerObsidianProtocolHandler(action: string, open: (parameters: Record<string, string>) => void): void {
    this.addresses.set(action, open);
  }
}

/** The element a view draws in. */
class Pane {
  ownerDocument: TestPage;
  place: Place = { left: 0, top: 0, right: 0, bottom: 0 };
  /** False once the person has gone to another tab. */
  isInFront = true;
  /** What the stylesheet is told. */
  readonly properties = new Map<string, string>();
  readonly style = { setProperty: (name: string, value: string) => void this.properties.set(name, value) };
  private hear: (() => void) | null = null;

  constructor(page: TestPage) {
    this.ownerDocument = page;
  }

  addClass(): void {}

  isShown(): boolean {
    return this.isInFront;
  }

  getBoundingClientRect(): Place {
    return this.place;
  }

  onWindowMigrated(listener: () => void): () => void {
    this.hear = listener;
    return () => (this.hear = null);
  }

  /** What happens as the person moves the tab to another window. */
  moveTo(page: TestPage): void {
    this.ownerDocument = page;
    this.hear?.();
  }
}

export class ItemView extends Component {
  readonly leaf: Leaf;
  readonly contentEl: Pane;

  constructor(leaf: Leaf) {
    super(leaf.app);
    this.leaf = leaf;
    this.contentEl = new Pane(leaf.app.page);
  }

  async close(): Promise<void> {
    this.unload();
    await this.onClose();
  }

  async onOpen(): Promise<void> {}
  async onClose(): Promise<void> {}
  onResize(): void {}
}

export class PluginSettingTab {
  readonly containerEl = { empty: () => undefined };

  display(): void {}
  hide(): void {}
}

export class Modal {
  /** The boxes on screen now. */
  static open: Modal[] = [];
  readonly contentEl = { empty: () => undefined };

  open(): void {
    Modal.open.push(this);
    this.onOpen();
  }

  close(): void {
    Modal.open = Modal.open.filter((other) => other !== this);
    this.onClose();
  }

  setTitle(): void {}
  onOpen(): void {}
  onClose(): void {}
}

/** An element, of which only the words count here. */
export class Words {
  private parts: Array<string | Words>;

  constructor(text = '') {
    this.parts = [text];
  }

  setText(text: string): void {
    this.parts = [text];
  }

  appendText(text: string): void {
    this.parts.push(text);
  }

  append(child: Words): void {
    this.parts.push(child);
  }

  toString(): string {
    return this.parts.join('');
  }
}

export const createDiv = ({ text }: { text: string }): Words => new Words(text);

export function createFragment(build: (fragment: Words) => void): Words {
  const fragment = new Words();
  build(fragment);
  return fragment;
}

/** A row with a field and a button. */
export class Setting {
  /** The row that was made last. */
  static last: Setting;
  /** Of each name, the row that was made last. */
  static readonly named = new Map<string, Setting>();
  private about: string | Words = '';
  isShown = true;
  readonly settingEl = { toggle: (isShown: boolean) => void (this.isShown = isShown) };
  typed = '';
  type: (value: string) => void = () => undefined;
  /** Takes the keyboard out of the field. */
  leave: () => void = () => undefined;
  press: () => unknown = () => undefined;

  constructor() {
    Setting.last = this;
  }

  get desc(): string {
    return String(this.about);
  }

  setDesc(desc: string | Words): this {
    this.about = desc;
    return this;
  }

  setName(name: string): this {
    Setting.named.set(name, this);
    return this;
  }

  setHeading(): this {
    return this;
  }

  addText(build: (field: unknown) => void): this {
    const field = {
      inputEl: {
        addEventListener: (name: string, hear: () => void) => {
          if (name === 'blur') this.leave = hear;
        },
        focus: () => undefined,
      },
      addOptions: () => field,
      setPlaceholder: () => field,
      setValue: (value: string) => ((this.typed = value), field),
      onChange: (hear: (value: string) => void) => ((this.type = hear), field),
    };
    build(field);
    return this;
  }

  addTextArea(build: (field: unknown) => void): this {
    return this.addText(build);
  }

  addDropdown(build: (field: unknown) => void): this {
    return this.addText(build);
  }

  addToggle(build: (toggle: unknown) => void): this {
    return this.addText(build);
  }

  addButton(build: (button: unknown) => void): this {
    const button = { setButtonText: () => button, setCta: () => button, onClick: (press: () => unknown) => ((this.press = press), button) };
    build(button);
    return this;
  }
}

export class Notice {
  /** Everything the person was told. */
  static told: string[] = [];

  constructor(message: string) {
    Notice.told.push(message);
  }
}

export const Platform = { isDesktopApp: false, isMobile: false };

export const requireApiVersion = (): boolean => true;

export const getLinkpath = (link: string): string => link.split('#')[0] ?? '';

export const normalizePath = (path: string): string => path.replace(/[\\/]+/g, '/').replace(/^\/|\/$/g, '') || '/';

/** What the addresses on the network answer; a test fills it. */
export const network = new Map<string, string>();

export async function requestUrl(address: string): Promise<{ text: string }> {
  const text = network.get(address);
  if (text === undefined) throw new Error(`Request failed: ${address}`);
  return { text };
}
