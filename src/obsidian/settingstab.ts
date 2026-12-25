import { PluginSettingTab, Setting } from 'obsidian';
import type { App, Plugin } from 'obsidian';

import { DEFAULT_LOCAL_BASE_URL, DEFAULT_MODELS } from '../ai/index.ts';
import type { ProviderId } from '../ai/provider.ts';
import { DEFAULT_SETTINGS } from '../settings.ts';
import type { Settings } from '../settings.ts';
import { ABOUT_ADDRESSES, WHERE_THE_ADDRESS_IS, understood } from './calendarwords.ts';

const PROVIDERS: Record<ProviderId, string> = {
  none: 'None (Focus works without one)',
  anthropic: 'Claude (Anthropic)',
  openai: 'OpenAI',
  gemini: 'Gemini (Google)',
  local: 'A model on my own machine',
};

/** What the tab needs from the plugin: the settings and a way to save a change. */
export interface SettingsOwner {
  config: Settings;
  updateSettings(change: (settings: Settings) => void): Promise<void>;
  /** Has the open Focus tabs read the connected calendars afresh. */
  readCalendars(): void;
}

/** Focus's page in Obsidian's settings: the assistant, the notes and the hours of the day, the Shortcut run at Start, the calendars. */
export class FocusSettingTab extends PluginSettingTab {
  private readonly owner: SettingsOwner;

  constructor(app: App, plugin: Plugin, owner: SettingsOwner) {
    super(app, plugin);
    this.owner = owner;
  }

  override display(): void {
    const { containerEl } = this;
    const settings = this.owner.config;
    containerEl.empty();

    new Setting(containerEl).setName('Assistant').setHeading();

    new Setting(containerEl)
      .setName('Provider')
      .setDesc('The assistant sorts the tray into tasks and makes a step smaller when you are stuck. Everything else works without it.')
      .addDropdown((dropdown) =>
        dropdown
          .addOptions(PROVIDERS)
          .setValue(settings.ai.provider)
          .onChange(async (value) => {
            await this.owner.updateSettings((s) => (s.ai.provider = value as ProviderId));
            this.display();
          }),
      );

    const provider = settings.ai.provider;
    if (provider !== 'none') {
      new Setting(containerEl)
        .setName('API key')
        .setDesc(
          provider === 'local'
            ? 'Only if your local server asks for one.'
            : 'Your own key. It is saved in this vault’s plugin settings file, which syncs with the vault, and is sent only to the provider you chose.',
        )
        .addText((text) => {
          text.inputEl.type = 'password';
          text.setValue(settings.ai.apiKey).onChange((value) => this.owner.updateSettings((s) => (s.ai.apiKey = value.trim())));
        });

      new Setting(containerEl)
        .setName('Model')
        .setDesc(provider === 'local' ? 'The name of the model your server runs.' : 'Leave empty for the default, a small and fast model.')
        .addText((text) =>
          text
            .setPlaceholder(DEFAULT_MODELS[provider])
            .setValue(settings.ai.model)
            .onChange((value) => this.owner.updateSettings((s) => (s.ai.model = value.trim()))),
        );
    }

    if (provider === 'local') {
      new Setting(containerEl)
        .setName('Server address')
        .setDesc('An OpenAI-compatible address, for example Ollama. On iPhone this must be an address the phone can reach.')
        .addText((text) =>
          text
            .setPlaceholder(DEFAULT_LOCAL_BASE_URL)
            .setValue(settings.ai.baseUrl)
            .onChange((value) => this.owner.updateSettings((s) => (s.ai.baseUrl = value.trim()))),
        );
    }

    new Setting(containerEl).setName('Notes').setHeading();

    new Setting(containerEl)
      .setName('Folder')
      .setDesc('Where Focus keeps its notes: tasks, the tray, appointments, the island and the daily log.')
      .addText((text) =>
        text.setValue(settings.folder).onChange((value) => this.owner.updateSettings((s) => (s.folder = value.trim() || 'Focus'))),
      );

    new Setting(containerEl)
      .setName('The day starts at')
      .setDesc('The time before which nothing is planned, as HH:MM.')
      .addText((text) =>
        text
          .setPlaceholder(DEFAULT_SETTINGS.dayStart)
          .setValue(settings.dayStart)
          .onChange((value) => this.owner.updateSettings((s) => (s.dayStart = value.trim()))),
      );

    new Setting(containerEl)
      .setName('Hard stop')
      .setDesc('The time after which nothing is planned, as HH:MM. Appointments go in appointments.md, one per line: - 2026-12-15 09:30 Team call')
      .addText((text) =>
        text.setPlaceholder('17:30').setValue(settings.hardStop).onChange((value) => this.owner.updateSettings((s) => (s.hardStop = value.trim()))),
      );

    new Setting(containerEl).setName('Timer').setHeading();

    new Setting(containerEl)
      .setName('Shortcut to run at Start')
      .setDesc('On iPhone and iPad, the name of an Apple Shortcut that is given the timer’s length in seconds, so it can ring at the end while Obsidian is paused; leave empty for none.')
      .addText((text) =>
        text.setValue(settings.shortcut).onChange((value) => this.owner.updateSettings((s) => (s.shortcut = value.trim()))),
      );

    this.displayCalendars();
  }

  /** The calendars are read only now, because an address that is half typed would be asked for as it stands. */
  override hide(): void {
    super.hide();
    this.owner.readCalendars();
  }

  private displayCalendars(): void {
    const { containerEl } = this;
    const { calendars } = this.owner.config;
    const answer = createDiv({ text: understood(calendars), attr: { role: 'status' } });

    new Setting(containerEl).setName('Your calendar').setHeading();

    new Setting(containerEl)
      .setName('Addresses')
      .setDesc(
        createFragment((desc) => {
          desc.appendText(ABOUT_ADDRESSES);
          desc.append(answer);
        }),
      )
      .addTextArea((area) => {
        area.inputEl.rows = 4;
        // An address is long, and broken over several lines it would look like several.
        area.inputEl.wrap = 'off';
        area
          .setPlaceholder('https://')
          .setValue(calendars)
          .onChange((value) => {
            answer.setText(understood(value));
            return this.owner.updateSettings((s) => (s.calendars = value));
          });
      });

    for (const { calendar, steps } of WHERE_THE_ADDRESS_IS) new Setting(containerEl).setName(`The address in ${calendar}`).setDesc(steps);
  }
}
