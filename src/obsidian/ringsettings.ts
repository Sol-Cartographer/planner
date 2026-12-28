import { Setting } from 'obsidian';

import { RINGS_SHORTCUT } from '../core/handoff.ts';
import { DEFAULT_SETTINGS } from '../settings.ts';
import type { RingSettings } from '../settings.ts';
import { addTimeField, answerLine, withAnswer } from './settingfields.ts';
import type { SettingsOwner } from './settingstab.ts';

const ABOUT_RINGING = `Focus keeps a list of what is planned and of a timer that runs, and the shortcut “${RINGS_SHORTCUT}” makes reminders of it in Apple’s Reminders. The titles are then there too, and in your iCloud if Reminders uses it. Focus’s README says how to get the shortcut.`;
const ABOUT_ALARM = 'What is planned rings until you stop it, on silent too. Off, it comes as an ordinary notification.';
const ABOUT_DAILY_WORD =
  'One small step to begin with, on days when nothing is planned. After three days it keeps quiet until you look in. Leave it empty for none.';

/** The part of the settings about ringing while Obsidian is closed. What it returns shows again how things stand. */
export function displayRings(containerEl: HTMLElement, owner: SettingsOwner): () => Promise<void> {
  const answer = answerLine('');
  const details: Setting[] = [];
  const isOn = () => owner.config.rings.on;
  const show = async () => {
    for (const { settingEl } of details) settingEl.toggle(isOn());
    const words = isOn() ? await owner.rings.standing().catch(() => '') : '';
    // It may have been switched off meanwhile.
    answer.setText(isOn() ? words : '');
  };
  const change = async (how: (rings: RingSettings) => void) => {
    await owner.updateSettings(({ rings }) => how(rings));
    await show();
  };
  const { alarm, dailyWordAt } = owner.config.rings;

  new Setting(containerEl).setName('Ringing on iPhone').setHeading();
  new Setting(containerEl)
    .setName('Ring while Obsidian is closed')
    .setDesc(withAnswer(ABOUT_RINGING, answer))
    .addToggle((toggle) => toggle.setValue(isOn()).onChange((on) => change((rings) => (rings.on = on))));
  details.push(
    new Setting(containerEl)
      .setName('As an alarm')
      .setDesc(ABOUT_ALARM)
      .addToggle((toggle) => toggle.setValue(alarm).onChange((isAlarm) => change((rings) => (rings.alarm = isAlarm)))),
    addTimeField(containerEl, {
      name: 'A word a day at',
      about: ABOUT_DAILY_WORD,
      usual: DEFAULT_SETTINGS.rings.dailyWordAt,
      saved: dailyWordAt,
      save: (time) => void change((rings) => (rings.dailyWordAt = time)),
      canBeEmpty: true,
    }),
  );
  void show();
  return show;
}
