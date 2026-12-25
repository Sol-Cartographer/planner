import { Modal, Notice, Plugin, Setting } from 'obsidian';
import type { App, ObsidianProtocolData } from 'obsidian';

import { alertsDue, blockAlerts, blocksStarting } from './core/alerts.ts';
import type { Alert } from './core/alerts.ts';
import { titleFromText } from './core/capture.ts';
import { toDay } from './core/dates.ts';
import { FOCUS_ACTION, thoughtFromAddress } from './core/handoff.ts';
import { createHost, notify } from './obsidian/host.ts';
import { FocusSettingTab } from './obsidian/settingstab.ts';
import type { SettingsOwner } from './obsidian/settingstab.ts';
import { VaultFiles } from './obsidian/vaultfiles.ts';
import { FocusView, VIEW_TYPE } from './obsidian/view.ts';
import { withDefaults } from './settings.ts';
import type { Settings } from './settings.ts';
import { NoteStore } from './store/notes.ts';

/** How often to look for a reminder that has come due. */
const ALERT_CHECK_MS = 30_000;

/** True both when nothing was ever out of place and when opening the tab has just tidied quietly. */
const ALREADY_TIDY = 'The Focus folder is already tidy.';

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
  private store!: NoteStore;
  private readonly alertsSent = new Set<string>();

  override async onload(): Promise<void> {
    this.config = withDefaults((await this.loadData()) as Partial<Settings> | null);
    const files = new VaultFiles(this.app, () => this.config.folder);
    this.store = new NoteStore(files);
    const host = createHost(this.app, this.store, files, {
      settings: () => this.config,
      version: this.manifest.version,
      saveLook: (look) => void this.updateSettings((settings) => (settings.look = look)),
      saveTidyConsent: (consent) => void this.updateSettings((settings) => (settings.tidy = consent)),
    });

    this.registerView(VIEW_TYPE, (leaf) => new FocusView(leaf, { store: this.store, host, settings: () => this.config }));
    this.addRibbonIcon('target', 'Open Focus', () => void this.openView());
    this.addSettingTab(new FocusSettingTab(this.app, this, this));

    this.addCommand({ id: 'open', name: 'Open', callback: () => void this.openView() });
    this.addCommand({
      id: 'capture',
      name: 'Catch a thought',
      callback: () => new CaptureModal(this.app, (thought) => this.catchThought(thought)).open(),
    });
    this.addCommand({
      id: 'send',
      name: 'Send this line to Focus',
      editorCallback: (editor, context) => {
        const title = titleFromText(editor.getSelection() || editor.getLine(editor.getCursor().line));
        if (title === null) return;
        void this.catchThought(title, context.file?.path ?? null).then(() => new Notice(`Saved to Focus: ${title}`));
      },
    });
    this.addCommand({
      id: 'reload',
      name: 'Reload from notes',
      callback: () => this.views().forEach((view) => void view.reload()),
    });

    this.addCommand({ id: 'tidy', name: 'Tidy the Focus folder', callback: () => void this.offerTidy() });
    this.addCommand({ id: 'look', name: 'Look', callback: () => void this.openLook() });

    this.registerObsidianProtocolHandler(FOCUS_ACTION, (parameters) => void this.openFromAddress(parameters));
    this.registerInterval(window.setInterval(() => void this.checkAlerts(), ALERT_CHECK_MS));
  }

  /** `obsidian://focus` opens the planner; with `capture=` the thought it carries is caught as if typed there. */
  private async openFromAddress(parameters: ObsidianProtocolData): Promise<void> {
    await this.openView();
    const thought = thoughtFromAddress(parameters);
    if (thought !== null) await this.catchThought(thought);
  }

  /** Applies a change to the settings, saves it and redraws any open Focus tab. */
  async updateSettings(change: (settings: Settings) => void): Promise<void> {
    change(this.config);
    await this.saveData(this.config);
    this.views().forEach((view) => view.draw());
  }

  private views(): FocusView[] {
    return this.app.workspace.getLeavesOfType(VIEW_TYPE).flatMap((leaf) => (leaf.view instanceof FocusView ? [leaf.view] : []));
  }

  private async openView(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    const leaf = existing ?? this.app.workspace.getLeaf('tab');
    if (!existing) await leaf.setViewState({ type: VIEW_TYPE, active: true });
    await this.app.workspace.revealLeaf(leaf);
  }

  /**
   * The command that asks the tidy question whatever was answered before. The question is put in
   * the Focus tab, so the tab is opened first; with nothing left out of place a notice says so.
   */
  private async offerTidy(): Promise<void> {
    await this.openView();
    const offered = (await this.views()[0]?.offerTidy()) ?? false;
    if (!offered) new Notice(ALREADY_TIDY);
  }

  /** The command that opens Look from anywhere. The sheet is drawn in the Focus tab, so the tab is opened first. */
  private async openLook(): Promise<void> {
    await this.openView();
    this.views()[0]?.openLook();
  }

  /**
   * Saves a thought as a task. Through the open Focus tab when there is one, so the screen follows;
   * otherwise straight into the vault, where the tab finds it when it next opens.
   */
  private async catchThought(thought: string, source: string | null = null): Promise<void> {
    if (thought.trim() === '') return;
    const view = this.views()[0];
    if (view) await view.capture(thought, source);
    else await this.store.createTask({ title: thought.trim(), source }, toDay(new Date()));
  }

  /**
   * Runs every half minute while Obsidian is open: starts a new day in any open Focus tab once the
   * date changes, then sends any reminder that has just come due, for an appointment, the hard stop
   * or a block of time set aside for a task.
   */
  private async checkAlerts(): Promise<void> {
    this.views().forEach((view) => void view.rollOver());
    const now = new Date();
    const day = toDay(now);
    const minute = now.getHours() * 60 + now.getMinutes();
    const appointments = await this.store.loadAppointments(day, day);
    this.sendAlerts(alertsDue(appointments, this.config.hardStop, day, minute, this.alertsSent));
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

/** A one-field box for catching a thought from anywhere in Obsidian, by command or hotkey. */
class CaptureModal extends Modal {
  private readonly onSave: (thought: string) => Promise<void>;

  constructor(app: App, onSave: (thought: string) => Promise<void>) {
    super(app);
    this.onSave = onSave;
  }

  override onOpen(): void {
    let thought = '';
    const save = () => {
      void this.onSave(thought);
      this.close();
    };

    this.setTitle('Catch a thought');
    new Setting(this.contentEl)
      .setDesc('It waits in the tray. Nothing to decide now.')
      .addText((text) => {
        text.setPlaceholder('Anything on your mind').onChange((value) => (thought = value));
        text.inputEl.addEventListener('keydown', (event) => {
          if (event.key === 'Enter') save();
        });
        window.setTimeout(() => text.inputEl.focus());
      })
      .addButton((button) => button.setButtonText('Save').setCta().onClick(save));
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}
