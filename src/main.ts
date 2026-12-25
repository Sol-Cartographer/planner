import { Notice, Plugin, normalizePath, requireApiVersion } from 'obsidian';
import type { ObsidianProtocolData, WorkspaceLeaf } from 'obsidian';

import { alertsDue, blockAlerts, blocksStarting } from './core/alerts.ts';
import type { Alert } from './core/alerts.ts';
import { titleFromText } from './core/capture.ts';
import { minuteAt, toDay } from './core/dates.ts';
import { FOCUS_ACTION, asksForDay, thoughtFromAddress } from './core/handoff.ts';
import { CaptureBox } from './obsidian/capturebox.ts';
import { CARD_COMMANDS } from './obsidian/cardcommands.ts';
import { createHost, notify, openFile } from './obsidian/host.ts';
import { FocusSettingTab } from './obsidian/settingstab.ts';
import type { SettingsOwner } from './obsidian/settingstab.ts';
import { TABLES_SINCE, TASK_TABLE, taskTable } from './obsidian/tasktable.ts';
import { VaultFiles } from './obsidian/vaultfiles.ts';
import { FocusView, VIEW_TYPE } from './obsidian/view.ts';
import { withDefaults } from './settings.ts';
import type { Settings } from './settings.ts';
import { NoteStore } from './store/notes.ts';
import type { FocusSession, Mode } from './ui/session.ts';

/** How often to look for a reminder that has come due. */
const ALERT_CHECK_MS = 30_000;

/** True both when nothing was ever out of place and when opening the tab has just tidied quietly. */
const ALREADY_TIDY = 'The Focus folder is already tidy.';
const NO_CARD = 'No card is waiting just now, so there is nothing to plan.';
const NOT_SAVED = 'That could not be saved just now. Your note is as it was.';
const NO_TABLE = 'The table could not be made just now.';

/**
 * Focus for Obsidian.
 *
 * This file only connects things: the notes in the vault, the view, the
 * settings page, the commands, the `obsidian://focus` address and the reminder check. The planner itself
 * lives in `core/` (rules) and `ui/` (screens) and knows nothing of Obsidian.
 */
export default class FocusPlugin extends Plugin implements SettingsOwner {
  /** Named `config` because Obsidian's Plugin class has its own `settings` member. */
  config: Settings = withDefaults(null);
  private files!: VaultFiles;
  private store!: NoteStore;
  private readonly alertsSent = new Set<string>();

  override async onload(): Promise<void> {
    await this.readSettings();
    this.files = new VaultFiles(this.app, () => this.config.folder);
    this.store = new NoteStore(this.files, () => toDay(new Date()));
    const host = createHost(this.app, this.store, this.files, {
      settings: () => this.config,
      manifest: this.manifest,
      saveLook: (look) => void this.updateSettings((settings) => (settings.look = look)),
      saveTidyConsent: (consent) => void this.updateSettings((settings) => (settings.tidy = consent)),
    });

    this.registerView(VIEW_TYPE, (leaf) => new FocusView(leaf, { store: this.store, files: this.files, host, settings: () => this.config }));
    this.addRibbonIcon('target', 'Open Focus', () => void this.openTab());
    this.addSettingTab(new FocusSettingTab(this.app, this, this));
    this.addCommands();

    this.registerObsidianProtocolHandler(FOCUS_ACTION, (parameters) => void this.openFromAddress(parameters));
    this.registerInterval(window.setInterval(() => void this.checkAlerts(), ALERT_CHECK_MS));
    // A folder that is renamed or moved is still the same planner, and must not be left for a new, empty one.
    this.registerEvent(
      this.app.vault.on('rename', ({ path }, oldPath) => {
        if (oldPath === normalizePath(this.config.folder)) void this.updateSettings((settings) => (settings.folder = path));
      }),
    );
  }

  /** Obsidian calls this when another device changed the settings. The next change made here would otherwise write over them. */
  override async onExternalSettingsChange(): Promise<void> {
    await this.readSettings();
    this.showSettings();
    this.readCalendars();
  }

  /** Applies a change to the settings and saves it. */
  async updateSettings(change: (settings: Settings) => void): Promise<void> {
    change(this.config);
    await this.saveData(this.config);
    this.showSettings();
  }

  private async readSettings(): Promise<void> {
    this.config = withDefaults((await this.loadData()) as Partial<Settings> | null);
  }

  /** Every open tab follows the settings, the look among them. */
  private showSettings(): void {
    for (const view of this.views()) {
      view.session?.tryLook(this.config.look);
      view.draw();
    }
  }

  readCalendars(): void {
    this.views().forEach((view) => void view.session?.readCalendars());
  }

  private addCommands(): void {
    this.addCommand({ id: 'open', name: 'Open', callback: () => void this.openTab() });
    this.addCommand({ id: 'calm', name: 'Open Calm', callback: () => void this.openIn('calm') });
    this.addCommandWhen('day', 'Open the day', () => this.config.look.parts.day, () => this.openIn('day'));
    this.addCommand({ id: 'full', name: 'Open Full', callback: () => void this.openIn('full') });

    for (const { id, name, can, run } of CARD_COMMANDS) {
      const canNow = () => {
        const session = sessionIn(this.tabInUse());
        return session !== null && can(session);
      };
      this.addCommandWhen(id, name, canNow, async () => {
        const session = await this.openIn('calm');
        if (session) await run(session);
      });
    }
    this.addCommandWhen('plan', 'Plan this card', () => this.config.look.parts.day, () => this.planCard());

    this.addCommand({ id: 'capture', name: 'Catch a thought', callback: () => this.openCaptureBox() });
    this.addCommand({
      id: 'send',
      name: 'Send this line to Focus',
      editorCallback: (editor, context) => {
        const title = titleFromText(editor.getSelection() || editor.getLine(editor.getCursor().line));
        if (title === null) return;
        void this.catchThought(title, context.file?.path ?? null).then((isSaved) => new Notice(isSaved ? `Saved to Focus: ${title}` : NOT_SAVED));
      },
    });

    this.addCommand({ id: 'look', name: 'Look', callback: () => void this.openTab().then((session) => session?.openSheet('look')) });
    this.addCommandWhen('table', 'Make a table of my tasks', () => requireApiVersion(TABLES_SINCE), () => this.makeTable());
    this.addCommand({ id: 'tidy', name: 'Tidy the Focus folder', callback: () => void this.offerTidy() });
    // A session does not open afresh while a timer runs or its win is on screen.
    const atRest = () => this.views().filter(({ session }) => session && !['running', 'won'].includes(session.getState().phase));
    this.addCommandWhen('reload', 'Reload from notes', () => atRest().length > 0, () => atRest().forEach(({ session }) => void session?.open()));
  }

  /** Adds a command that Obsidian offers only while it can do something. */
  private addCommandWhen(id: string, name: string, can: () => boolean, run: () => unknown): void {
    this.addCommand({
      id,
      name,
      checkCallback: (checking) => {
        if (!can()) return false;
        if (!checking) void run();
        return true;
      },
    });
  }

  private views(): FocusView[] {
    return this.app.workspace.getLeavesOfType(VIEW_TYPE).flatMap((leaf) => (leaf.view instanceof FocusView ? [leaf.view] : []));
  }

  /** The Focus tab the person is in, or else the first that is open. */
  private tabInUse(): WorkspaceLeaf | undefined {
    const { workspace } = this.app;
    return workspace.getActiveViewOfType(FocusView)?.leaf ?? workspace.getLeavesOfType(VIEW_TYPE)[0];
  }

  /** Brings the Focus tab forward, or opens one. */
  private async openTab(): Promise<FocusSession | null> {
    const { workspace } = this.app;
    const existing = this.tabInUse();
    const leaf = existing ?? workspace.getLeaf('tab');
    if (!existing) await leaf.setViewState({ type: VIEW_TYPE, active: true });
    await workspace.revealLeaf(leaf);
    return sessionIn(leaf);
  }

  private async openIn(mode: Mode): Promise<FocusSession | null> {
    const session = await this.openTab();
    if (session && session.getState().mode !== mode) session.setMode(mode);
    return session;
  }

  /** `obsidian://focus` opens the planner, with `screen=day` on the Day screen; a thought in `capture=` is caught as if typed there. */
  private async openFromAddress(parameters: ObsidianProtocolData): Promise<void> {
    if (asksForDay(parameters)) await this.openIn('day');
    else await this.openTab();
    const thought = thoughtFromAddress(parameters);
    if (thought !== null && !(await this.catchThought(thought))) this.openCaptureBox(thought);
  }

  private async planCard(): Promise<void> {
    const session = await this.openIn('calm');
    if (session?.card) await session.openAbout('plan', session.card.task.id);
    else new Notice(NO_CARD);
  }

  /**
   * The command that asks the tidy question whatever was answered before. The question is put in
   * the Focus tab, so the tab is opened first; with nothing left out of place a notice says so.
   */
  private async offerTidy(): Promise<void> {
    const session = await this.openTab();
    if (!(await session?.offerTidy())) new Notice(ALREADY_TIDY);
  }

  /** Makes the table of open tasks, unless there is one already, and opens it. */
  private async makeTable(): Promise<void> {
    try {
      await this.files.change(TASK_TABLE, (there) => (there === null ? taskTable(this.files.fullPath('tasks')) : null));
      await openFile(this.app, this.files.fullPath(TASK_TABLE));
    } catch {
      new Notice(NO_TABLE);
    }
  }

  private openCaptureBox(unsaved?: string): void {
    new CaptureBox(this.app, (thought) => this.catchThought(thought), unsaved).open();
  }

  /**
   * Saves a thought as a task. Through the open Focus tab when there is one, so the screen follows;
   * otherwise straight into the vault. False when it could not be saved.
   */
  private async catchThought(thought: string, source: string | null = null): Promise<boolean> {
    const session = sessionIn(this.tabInUse());
    if (session) return session.capture(thought, source);
    const title = thought.trim();
    if (title === '') return true;
    try {
      await this.store.createTask({ title, source }, toDay(new Date()));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Runs every half minute while Obsidian is open: keeps the clock of any open Focus tab, then sends
   * any reminder that has just come due, for an appointment, the hard stop or a block of time set
   * aside for a task. A connected calendar sends its own.
   */
  private async checkAlerts(): Promise<void> {
    this.views().forEach((view) => void view.session?.beat());
    const now = new Date();
    const day = toDay(now);
    const minute = minuteAt(now);
    const appointments = await this.store.loadAppointments(day, day);
    this.sendAlerts(alertsDue(appointments, this.config.hardStop, day, minute, this.alertsSent));

    if (!this.config.look.parts.day) return;
    const starting = blocksStarting(await this.store.loadBlocks(day, day), day, minute);
    // Reading every task note twice a minute would be waste, so they are read only when a block is starting.
    if (starting.length > 0) this.sendAlerts(blockAlerts(starting, await this.store.loadTasks(), this.alertsSent));
  }

  private sendAlerts(alerts: readonly Alert[]): void {
    for (const alert of alerts) {
      this.alertsSent.add(alert.key);
      notify(alert.title, alert.body);
    }
  }
}

/** The session of a Focus tab; null for one that Obsidian has not drawn yet. */
function sessionIn(leaf: WorkspaceLeaf | undefined): FocusSession | null {
  return leaf?.view instanceof FocusView ? leaf.view.session : null;
}
