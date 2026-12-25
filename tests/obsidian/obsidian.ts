/** What Focus uses of the `obsidian` module, doing only what the tests need. What Obsidian really does is not proven by it. */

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
}

class Component {
  readonly app: AppLike;
  private readonly refs: EventRef[] = [];
  private readonly intervals: Array<ReturnType<typeof setInterval>> = [];

  constructor(app: AppLike) {
    this.app = app;
  }

  registerEvent(ref: EventRef): void {
    this.refs.push(ref);
  }

  registerInterval(id: ReturnType<typeof setInterval>): void {
    this.intervals.push(id);
  }

  unload(): void {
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

export class ItemView extends Component {
  readonly leaf: Leaf;
  readonly contentEl = { addClass: () => undefined };

  constructor(leaf: Leaf) {
    super(leaf.app);
    this.leaf = leaf;
  }

  async close(): Promise<void> {
    this.unload();
    await this.onClose();
  }

  async onOpen(): Promise<void> {}
  async onClose(): Promise<void> {}
}

export class PluginSettingTab {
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
  }

  setTitle(): void {}
  onOpen(): void {}
}

/** A row with a field and a button. */
export class Setting {
  /** The row that was made last. */
  static last: Setting;
  desc = '';
  typed = '';
  type: (value: string) => void = () => undefined;
  press: () => unknown = () => undefined;

  constructor() {
    Setting.last = this;
  }

  setDesc(desc: string): this {
    this.desc = desc;
    return this;
  }

  addText(build: (text: unknown) => void): this {
    const text = {
      inputEl: { addEventListener: () => undefined, focus: () => undefined },
      setPlaceholder: () => text,
      setValue: (value: string) => ((this.typed = value), text),
      onChange: (hear: (value: string) => void) => ((this.type = hear), text),
    };
    build(text);
    return this;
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

export const normalizePath = (path: string): string => path.replace(/[\\/]+/g, '/').replace(/^\/|\/$/g, '') || '/';

/** What the addresses on the network answer; a test fills it. */
export const network = new Map<string, string>();

export async function requestUrl(address: string): Promise<{ text: string }> {
  const text = network.get(address);
  if (text === undefined) throw new Error(`Request failed: ${address}`);
  return { text };
}
