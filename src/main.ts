import { Notice, Plugin, normalizePath, requireApiVersion } from 'obsidian';
import type { ObsidianProtocolData, WorkspaceLeaf } from 'obsidian';

import { titleFromText } from './core/capture.ts';
import { toDay } from './core/dates.ts';
import { FOCUS_ACTION, asksForDay, thoughtFromAddress } from './core/handoff.ts';
import { CaptureBox } from './obsidian/capturebox.ts';
import { CARD_COMMANDS } from './obsidian/cardcommands.ts';
import { createHost, openFile } from './obsidian/host.ts';
import { Reminders } from './obsidian/reminders.ts';
import { createRings } from './obsidian/ringing.ts';
import { FocusSettingTab } from './obsidian/settingstab.ts';
import type { SettingsOwner } from './obsidian/settingstab.ts';
import { TABLES_SINCE, TASK_TABLE, taskTable, withFolder } from './obsidian/tasktable.ts';
import { VaultFiles, guardedFiles } from './obsidian/vaultfiles.ts';
import { FocusView, VIEW_TYPE } from './obsidian/view.ts';
import { withDefaults } from './settings.ts';
import type { Settings } from './settings.ts';
import type { Files } from './store/files.ts';
import { NoteStore, taskIdAt } from './store/notes.ts';
import { UnderWay } from './store/underway.ts';
import type { RingList } from './ui/ringlist.ts';
import { forgetUnsaved } from './ui/saving.ts';
import type { FocusSession, Host, Mode } from './ui/session.ts';

/** How often the open tabs are told of the time, and what has come due is looked for. */
const BEAT_MS = 30_000;

/** True both when nothing was ever out of place and when opening the tab has just tidied quietly. */
const ALREADY_TIDY = 'The Focus folder is already tidy.';
const NO_CARD = 'No card is waiting just now, so there is nothing to plan.';
const NOT_SAVED = 'That could not be saved just now. Your note is as it was.';
const NO_TABLE = 'The table could not be made just now.';
const FOLDER_STAYS = 'The folder stays as it was while a timer runs or its win is on screen. Choose the new one again after that.';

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
  rings!: RingList;
  private files!: VaultFiles;
  /** The same files, for all that is written: quitting waits for it, and what is cut off is made up for. */
  private safeFiles!: Files;
  private store!: NoteStore;
  private readonly underWay = new UnderWay();
  private host!: Host;

  override async onload(): Promise<void> {
    await this.readSettings();
    this.files = new VaultFiles(this.app, () => this.config.folder);
    this.safeFiles = this.underWay.counted(await guardedFiles(this.app, this.files, this.manifest));
    this.store = new NoteStore(this.safeFiles, () => toDay(new Date()));
    const session = () => sessionIn(this.tabInUse());
    this.rings = createRings(this, { settings: () => this.config, underWay: this.underWay, views: () => this.views(), session });
    this.host = createHost(this.app, this.store, this.files, {
      settings: () => this.config,
      manifest: this.manifest,
      rings: this.rings,
      saveLook: (look) => void this.updateSettings((settings) => (settings.look = look)),
      saveHeapWay: (way) => void this.updateSettings((settings) => (settings.heapWay = way)),
      saveTidyConsent: (consent) => void this.updateSettings((settings) => (settings.tidy = consent)),
    });

    this.registerView(VIEW_TYPE, (leaf) => new FocusView(leaf, { store: this.store, files: this.files, host: this.host, settings: () => this.config }));
    this.addRibbonIcon('target', 'Open Focus', () => void this.openTab());
    this.addSettingTab(new FocusSettingTab(this.app, this));
    this.addCommands();

    this.registerObsidianProtocolHandler(FOCUS_ACTION, (parameters) => void this.openFromAddress(parameters));
    const reminders = new Reminders(this.store, () => this.config);
    const beat = () => {
      this.sessions().forEach((session) => void session.beat());
      void reminders.check();
    };
    this.registerInterval(window.setInterval(beat, BEAT_MS));
    // A folder that is renamed or moved is still the same planner, and must not be left for a new, empty one.
    this.registerEvent(
      this.app.vault.on('rename', ({ path }, oldPath) => {
        if (oldPath === this.folder) void this.followFolder(path);
      }),
    );
    // Obsidian is asked to wait until this has come to its end. An older one may not, so what is typed is saved long before.
    this.registerEvent(this.app.workspace.on('quit', (tasks) => tasks.addPromise(this.saveEverything())));
  }

  /** Has every open tab save what is typed there, and waits until that and all else is saved. */
  private saveEverything(): Promise<void> {
    this.sessions().forEach((session) => session.leave());
    return this.underWay.quiet();
  }

  /** Obsidian calls this when another device changed the settings. The next change made here would otherwise write over them. */
  override async onExternalSettingsChange(): Promise<void> {
    const { folder } = this;
    await this.readSettings();
    this.showSettings();
    if (this.folder !== folder) this.goOnFrom(folder);
    this.readCalendars();
  }

  async updateSettings(change: (settings: Settings) => void): Promise<void> {
    change(this.config);
    await this.underWay.count(this.saveData(this.config));
    this.showSettings();
  }

  private async readSettings(): Promise<void> {
    this.config = withDefaults((await this.loadData()) as Partial<Settings> | null);
  }

  /** Not while a timer runs or its win is on screen, because what these still write belongs in the folder they began in. */
  async chooseFolder(folder: string): Promise<void> {
    const before = this.folder;
    if (normalizePath(folder) === before) return;
    if (this.sessions().some(({ isBusy }) => isBusy)) {
      new Notice(FOLDER_STAYS);
      return;
    }
    await this.updateSettings((settings) => (settings.folder = folder));
    this.goOnFrom(before);
  }

  /** Goes on in the folder that is set now. An empty planner needs a word when there are tasks in the folder from before. */
  private goOnFrom(before: string): void {
    const beginsAnew = this.hasTasks(before) && !this.hasTasks(this.folder);
    // It stays until it is pressed, because it is said only once.
    if (beginsAnew) new Notice(`Focus begins anew in “${this.folder}”. Your notes are still in “${before}”.`, 0);
    forgetUnsaved();
    void this.openAfresh().then(() => this.rings.startOver());
  }

  private hasTasks(folder: string): boolean {
    const files = new VaultFiles(this.app, () => folder);
    return this.app.vault.getMarkdownFiles().some(({ path }) => taskIdAt(files.pathInFolder(path) ?? '') !== null);
  }

  /** The notes moved along with the folder, so nothing is read again. Only the table of tasks names the folder in its text. */
  private async followFolder(path: string): Promise<void> {
    const before = this.files.fullPath('tasks');
    await this.updateSettings((settings) => (settings.folder = path));
    const after = this.files.fullPath('tasks');
    await this.safeFiles.change(TASK_TABLE, (table) => table && withFolder(table, before, after));
  }

  private get folder(): string {
    return normalizePath(this.config.folder);
  }

  /** Every open tab follows the settings, the look among them. */
  private showSettings(): void {
    for (const view of this.views()) {
      view.session?.tryLook(this.config.look);
      view.draw();
    }
    // Also without a tab, a list is emptied once it is switched off.
    this.rings.keepUp();
  }

  readCalendars(): void {
    this.sessions().forEach((session) => void session.readCalendars());
  }

  private openAfresh(): Promise<unknown> {
    return Promise.all(this.sessions().map((session) => session.open()));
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
        const wasRunning = sessionIn(this.tabInUse())?.getState().phase === 'running';
        const session = await this.openIn('calm');
        if (session) await run(session, wasRunning);
      });
    }
    this.addCommandWhen('plan', 'Plan this card', () => this.config.look.parts.day, () => this.planCard());

    this.addCommand({ id: 'capture', name: 'Catch a thought', callback: () => this.openCaptureBox() });
    this.addCommand({ id: 'empty', name: 'Empty your head', callback: () => void this.openTab().then((session) => session?.openHeap()) });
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
    this.addCommandWhen('reload', 'Reload from notes', () => this.sessions().some(({ isBusy }) => !isBusy), () => this.openAfresh());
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

  private sessions(): FocusSession[] {
    return this.views().flatMap(({ session }) => session ?? []);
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
    const open = () => (asksForDay(parameters) ? this.openIn('day') : this.openTab());
    const thought = thoughtFromAddress(parameters);
    if (thought === null) {
      await open();
      return;
    }
    // The words are nowhere else, and a tab can take a while to open.
    const isSaved = await this.host.draft.saveThought(thought, () => open().then(() => this.catchThought(thought)));
    if (!isSaved) this.openCaptureBox();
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
    if (session && !(await session.offerTidy())) new Notice(ALREADY_TIDY);
  }

  /** Makes the table of open tasks, unless there is one already, and opens it. */
  private async makeTable(): Promise<void> {
    try {
      await this.safeFiles.change(TASK_TABLE, (there) => (there === null ? taskTable(this.files.fullPath('tasks')) : null));
      await openFile(this.app, this.files.fullPath(TASK_TABLE));
    } catch {
      new Notice(NO_TABLE);
    }
  }

  private openCaptureBox(): void {
    new CaptureBox(this.app, this.host.draft, (thought) => this.catchThought(thought)).open();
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
}

/** The session of a Focus tab; null for one that Obsidian has not drawn yet. */
function sessionIn(leaf: WorkspaceLeaf | undefined): FocusSession | null {
  return leaf?.view instanceof FocusView ? leaf.view.session : null;
}
