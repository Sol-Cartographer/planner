import { PluginSettingTab, Setting } from 'obsidian';
import type { App, Plugin, TextComponent } from 'obsidian';

import { DEFAULT_LOCAL_BASE_URL, DEFAULT_MODELS } from '../ai/index.ts';
import type { ProviderId } from '../ai/provider.ts';
import { minuteOfDay } from '../core/alerts.ts';
import { MAX_TIMER_MINUTES, MIN_MINUTES, cleanTimer } from '../core/tasks.ts';
import { DEFAULT_PROGRESS } from '../core/types.ts';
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

/** What the tab needs from the plugin: the settings and the ways to change them. */
export interface SettingsOwner {
  config: Settings;
  updateSettings(change: (settings: Settings) => void): Promise<void>;
  /** Goes on with the notes in this folder, or tells the person why not. */
  chooseFolder(folder: string): Promise<void>;
  /** Has the open Focus tabs read the connected calendars afresh. */
  readCalendars(): void;
}

/** Focus's page in Obsidian's settings: the assistant, the notes and the hours of the day, the timer, the calendars. */
export class FocusSettingTab extends PluginSettingTab {
  private readonly owner: SettingsOwner;
  /** Typed in the two fields that are saved only when the page is left, because half a path or half an address would be used as it stands. */
  private typed: Partial<Pick<Settings, 'folder' | 'calendars'>> = {};

  constructor(app: App, owner: Plugin & SettingsOwner) {
    super(app, owner);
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
      .setDesc('Where Focus keeps its notes: tasks, the plan, appointments, the island and the log.')
      .addText((text) =>
        text
          .setPlaceholder(DEFAULT_SETTINGS.folder)
          .setValue(this.typed.folder ?? settings.folder)
          .onChange((value) => (this.typed.folder = value)),
      );

    this.displayTime('dayStart', 'The day starts at', 'The time before which nothing is planned, as HH:MM.');
    this.displayTime(
      'hardStop',
      'Hard stop',
      'The time after which nothing is planned, as HH:MM. Appointments go in appointments.md, one per line: - 2026-12-15 09:30 Team call',
    );

    this.displayTimer();
    this.displayCalendars();
  }

  override hide(): void {
    super.hide();
    void this.saveTyped();
  }

  private async saveTyped(): Promise<void> {
    const { folder, calendars } = this.typed;
    this.typed = {};
    if (calendars !== undefined) await this.owner.updateSettings((s) => (s.calendars = calendars));
    if (folder !== undefined) await this.owner.chooseFolder(folder.trim() || DEFAULT_SETTINGS.folder);
    this.owner.readCalendars();
  }

  /** A time of day. What cannot be read as one is not saved, and the line under the field says so. */
  private displayTime(which: 'dayStart' | 'hardStop', name: string, about: string): void {
    const isTime = (value: string) => minuteOfDay(value) !== null;
    const answerTo = (value: string) => (isTime(value) ? '' : `Not a time yet. Write it as ${DEFAULT_SETTINGS[which]}.`);
    const saved = this.owner.config[which];
    const answer = answerLine(answerTo(saved));
    new Setting(this.containerEl)
      .setName(name)
      .setDesc(withAnswer(about, answer))
      .addText((text) =>
        text
          .setPlaceholder(DEFAULT_SETTINGS[which])
          .setValue(saved)
          .onChange((value) => {
            answer.setText(answerTo(value));
            if (isTime(value)) void this.owner.updateSettings((s) => (s[which] = value.trim()));
          }),
      );
  }

  private displayTimer(): void {
    const { containerEl, owner } = this;
    const usual = DEFAULT_SETTINGS.startMinutes;
    const range = `In minutes, from ${MIN_MINUTES} to ${MAX_TIMER_MINUTES}.`;
    new Setting(containerEl).setName('Timer').setHeading();

    new Setting(containerEl)
      .setName('Start runs for')
      .setDesc(`${range} A single task can have its own: press the pencil on its card.`)
      .addText((text) => {
        const save = (minutes: number | null) => owner.updateSettings((s) => (s.startMinutes = minutes ?? usual));
        makeMinutesField(text.setPlaceholder(String(usual)), () => owner.config.startMinutes, save);
      });

    new Setting(containerEl)
      .setName('Keep going runs for')
      .setDesc(
        `${range} Leave it empty and it grows with you: ${DEFAULT_PROGRESS.keepGoing} at first, a little more when that goes well, a little less when it was too long.`,
      )
      .addText((text) => {
        const save = (minutes: number | null) => owner.updateSettings((s) => (s.keepGoingMinutes = minutes));
        makeMinutesField(text.setPlaceholder('Grows with you'), () => owner.config.keepGoingMinutes, save);
      });

    new Setting(containerEl)
      .setName('Shortcut to run at Start')
      .setDesc('On iPhone and iPad, the name of an Apple Shortcut that is given the timer’s length in seconds, so it can ring at the end while Obsidian is paused; leave empty for none.')
      .addText((text) =>
        text.setValue(owner.config.shortcut).onChange((value) => owner.updateSettings((s) => (s.shortcut = value.trim()))),
      );
  }

  private displayCalendars(): void {
    const { containerEl } = this;
    const calendars = this.typed.calendars ?? this.owner.config.calendars;
    const answer = answerLine(understood(calendars));

    new Setting(containerEl).setName('Your calendar').setHeading();

    new Setting(containerEl)
      .setName('Addresses')
      .setDesc(withAnswer(ABOUT_ADDRESSES, answer))
      .addTextArea((area) => {
        area.inputEl.rows = 4;
        // An address is long, and broken over several lines it would look like several.
        area.inputEl.wrap = 'off';
        area
          .setPlaceholder('https://')
          .setValue(calendars)
          .onChange((value) => {
            answer.setText(understood(value));
            this.typed.calendars = value;
          });
      });

    for (const { calendar, steps } of WHERE_THE_ADDRESS_IS) new Setting(containerEl).setName(`The address in ${calendar}`).setDesc(steps);
  }
}

/** Turns a field into one for minutes. `save` is given null when what is typed is no length. */
function makeMinutesField(text: TextComponent, saved: () => number | null, save: (minutes: number | null) => Promise<void>): void {
  const show = () => text.setValue(String(saved() ?? ''));
  text.inputEl.type = 'number';
  // Once the field is left it says what was saved, which is never out of range.
  text.inputEl.addEventListener('blur', show);
  show().onChange((value) => save(cleanTimer(Number.parseFloat(value))));
}

/** The line under a field that answers what is typed there; a screen reader says it aloud. */
function answerLine(text: string): HTMLElement {
  return createDiv({ text, attr: { role: 'status' } });
}

function withAnswer(about: string, answer: HTMLElement): DocumentFragment {
  return createFragment((desc) => {
    desc.appendText(about);
    desc.append(answer);
  });
}
