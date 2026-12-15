import { Modal, Plugin, Setting } from 'obsidian';
import type { App } from 'obsidian';

import { alertsDue } from './core/alerts.ts';
import { toDay } from './core/dates.ts';
import { createHost, notify } from './obsidian/host.ts';
import { FocusSettingTab } from './obsidian/settingstab.ts';
import type { SettingsOwner } from './obsidian/settingstab.ts';
import { FocusView, VIEW_TYPE } from './obsidian/view.ts';
import { withDefaults } from './settings.ts';
import type { Settings } from './settings.ts';
import { VaultStore } from './store/vault.ts';

/** How often to look for a reminder that has come due. */
const ALERT_CHECK_MS = 30_000;

/**
 * Focus for Obsidian.
 *
 * This file only connects things: the vault-backed store, the view, the
 * settings page, two commands and the reminder check. The planner itself
 * lives in `core/` (rules) and `ui/` (screens) and knows nothing of Obsidian.
 */
export default class FocusPlugin extends Plugin implements SettingsOwner {
  /** Named `config` because Obsidian's Plugin class has its own `settings` member. */
  config: Settings = withDefaults(null);
  private store!: VaultStore;
  private readonly alertsSent = new Set<string>();

  override async onload(): Promise<void> {
    this.config = withDefaults((await this.loadData()) as Partial<Settings> | null);
    this.store = new VaultStore(this.app, () => this.config.folder);
    const host = createHost(this.app, this.store, () => this.config, (look) => {
      void this.updateSettings((settings) => (settings.look = look));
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
      id: 'reload',
      name: 'Reload from notes',
      callback: () => this.views().forEach((view) => void view.reload()),
    });

    this.registerInterval(window.setInterval(() => void this.checkAlerts(), ALERT_CHECK_MS));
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

  private async catchThought(thought: string): Promise<void> {
    if (thought.trim() === '') return;
    await this.store.addToTray(thought);
    this.views().forEach((view) => void view.reload());
  }

  /** Sends any appointment or hard-stop reminder that has just come due. Runs whenever Obsidian is open. */
  private async checkAlerts(): Promise<void> {
    const now = new Date();
    const day = toDay(now);
    const appointments = await this.store.loadAppointments(day);
    const minute = now.getHours() * 60 + now.getMinutes();
    for (const alert of alertsDue(appointments, this.config.hardStop, day, minute, this.alertsSent)) {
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
