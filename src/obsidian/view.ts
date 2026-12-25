import { ItemView } from 'obsidian';
import type { WorkspaceLeaf } from 'obsidian';
import { h, render } from 'preact';

import type { Settings } from '../settings.ts';
import { App } from '../ui/App.tsx';
import { FocusSession } from '../ui/session.ts';
import type { Host } from '../ui/session.ts';
import type { Store } from '../store/store.ts';

export const VIEW_TYPE = 'focus-view';

/** What the view needs from the plugin that owns it. */
export interface ViewContext {
  store: Store;
  host: Host;
  settings: () => Settings;
}

/** The Focus tab: one session, drawn by the Preact app into this pane. */
export class FocusView extends ItemView {
  private readonly context: ViewContext;
  private session: FocusSession | null = null;

  constructor(leaf: WorkspaceLeaf, context: ViewContext) {
    super(leaf);
    this.context = context;
  }

  override getViewType(): string {
    return VIEW_TYPE;
  }

  override getDisplayText(): string {
    return 'Focus';
  }

  override getIcon(): string {
    return 'target';
  }

  override async onOpen(): Promise<void> {
    this.contentEl.addClass('focus-host');
    this.session = new FocusSession(this.context.store, this.context.host, this.context.settings().look);
    this.draw();
    await this.session.open();
  }

  override async onClose(): Promise<void> {
    render(null, this.contentEl);
    this.session?.close();
    this.session = null;
  }

  /** Redraws with the current settings, after they change. */
  draw(): void {
    if (!this.session) return;
    render(h(App, { session: this.session, hardStop: this.context.settings().hardStop }), this.contentEl);
  }

  /** Reads the notes again, for changes made by hand or by another device. */
  async reload(): Promise<void> {
    await this.session?.open();
  }

  /** Catches a thought through the open view, so the screen shows it at once. */
  async capture(thought: string, source: string | null = null): Promise<void> {
    await this.session?.capture(thought, source);
  }

  /** Puts the tidy question on screen, or tidies at once after an earlier yes. False when there is nothing to tidy. */
  async offerTidy(): Promise<boolean> {
    return (await this.session?.offerTidy()) ?? false;
  }

  /** Opens Look, the sheet that changes the design, theme, shape and font. */
  openLook(): void {
    this.session?.openSheet('look');
  }

  /** Keeps up with the clock, and starts a fresh day if the date has changed while the tab was left open. */
  async rollOver(): Promise<void> {
    await this.session?.beat();
  }
}
