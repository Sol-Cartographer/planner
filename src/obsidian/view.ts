import { ItemView, Platform } from 'obsidian';
import type { WorkspaceLeaf } from 'obsidian';
import { h, render } from 'preact';

import type { Settings } from '../settings.ts';
import type { Store } from '../store/store.ts';
import { App } from '../ui/App.tsx';
import { newsIn, tellOfChanges } from '../ui/notenews.ts';
import type { FileReport } from '../ui/notenews.ts';
import { FocusSession } from '../ui/session.ts';
import type { Host } from '../ui/session.ts';
import type { VaultFiles } from './vaultfiles.ts';

export const VIEW_TYPE = 'focus-view';

/** How long reports about files are gathered. One change can bring several within moments, and a sync a hundred notes at once. */
const GATHER_MS = 300;

/** What the view needs from the plugin that owns it. */
export interface ViewContext {
  store: Store;
  files: VaultFiles;
  host: Host;
  settings: () => Settings;
}

/** The Focus tab: one session, drawn by the Preact app into this pane. */
export class FocusView extends ItemView {
  /** Null while the tab is closed. */
  session: FocusSession | null = null;
  private readonly context: ViewContext;
  private reports: FileReport[] = [];
  /** Obsidian's status bar gets higher after a start, as plugins put their words there, and no view is told of it. */
  private readonly barWatcher = new ResizeObserver(() => this.onResize());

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
    this.listen();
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
    const page = this.contentEl.ownerDocument;
    render(h(App, { session: this.session, hardStop: this.context.settings().hardStop, page }), this.contentEl);
    this.barWatcher.disconnect();
    if (this.statusBar) this.barWatcher.observe(this.statusBar);
    this.onResize();
  }

  /** Whether the person can see it: its tab is in front, and the window that it is in. */
  get isSeen(): boolean {
    return this.contentEl.isShown() && !this.contentEl.ownerDocument.hidden;
  }

  /** The one in the window that the tab is in. A window of its own has none. */
  private get statusBar(): Element | null {
    return this.contentEl.ownerDocument.querySelector('.status-bar');
  }

  /**
   * Tells the stylesheet how much of the pane's foot Obsidian covers. On a phone that is its floating bar, for which it keeps a
   * value of its own. Elsewhere it is the status bar, which a theme can have in another place.
   */
  override onResize(): void {
    this.contentEl.style.setProperty('--focus-status-bar', Platform.isMobile ? 'var(--view-bottom-spacing)' : this.coveredByStatusBar());
  }

  private coveredByStatusBar(): string {
    const pane = this.contentEl.getBoundingClientRect();
    const bar = this.statusBar?.getBoundingClientRect();
    const isAcross = bar !== undefined && bar.left < pane.right && bar.right > pane.left;
    const isAtFoot = isAcross && bar.top < pane.bottom && bar.top > (pane.top + pane.bottom) / 2;
    return `${isAtFoot ? pane.bottom - bar.top : 0}px`;
  }

  /** Follows the notes, Obsidian's theme and the tab itself, which can be moved to another window, until it closes. */
  private listen(): void {
    const { vault, workspace } = this.app;
    this.registerEvent(vault.on('create', (file) => this.report(null, file.path)));
    this.registerEvent(vault.on('modify', (file) => this.report(file.path, file.path)));
    this.registerEvent(vault.on('delete', (file) => this.report(file.path, null)));
    this.registerEvent(vault.on('rename', (file, oldPath) => this.report(oldPath, file.path)));
    this.registerEvent(workspace.on('css-change', () => this.draw()));
    this.register(this.contentEl.onWindowMigrated(() => this.draw()));
    this.register(() => this.barWatcher.disconnect());
  }

  private report(before: string | null, after: string | null): void {
    const inFolder = (path: string | null) => (path === null ? null : this.context.files.pathInFolder(path));
    const report = { before: inFolder(before), after: inFolder(after) };
    if (report.before === null && report.after === null) return;
    this.reports.push(report);
    // At once, because whatever is saved from now on belongs in the note of that name.
    if (newsIn([report]).renamed.length > 0) void this.tellSession();
    else if (this.reports.length === 1) window.setTimeout(() => void this.tellSession(), GATHER_MS);
  }

  private async tellSession(): Promise<void> {
    const reports = this.reports.splice(0);
    if (this.session) await tellOfChanges(this.session, reports);
  }
}
