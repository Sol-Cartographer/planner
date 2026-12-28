/** What more than one part of the settings page is made of. */

import { Setting } from 'obsidian';

import { minuteOfDay } from '../core/alerts.ts';

/** The line under a field that answers what is typed there; a screen reader says it aloud. */
export function answerLine(text: string): HTMLElement {
  return createDiv({ text, attr: { role: 'status' } });
}

export function withAnswer(about: string, answer: HTMLElement): DocumentFragment {
  return createFragment((desc) => {
    desc.appendText(about);
    desc.append(answer);
  });
}

interface TimeField {
  name: string;
  about: string;
  usual: string;
  saved: string;
  save: (time: string) => void;
  /** Whether it can be left empty, for no time at all. */
  canBeEmpty?: boolean;
}

/** A time of day. What cannot be read as one is not saved, and the line under the field says so. */
export function addTimeField(containerEl: HTMLElement, { name, about, usual, saved, save, canBeEmpty = false }: TimeField): Setting {
  const isFine = (value: string) => minuteOfDay(value) !== null || (canBeEmpty && value.trim() === '');
  const answerTo = (value: string) => (isFine(value) ? '' : `Not a time yet. Write it as ${usual}.`);
  const answer = answerLine(answerTo(saved));
  return new Setting(containerEl)
    .setName(name)
    .setDesc(withAnswer(about, answer))
    .addText((text) =>
      text
        .setPlaceholder(canBeEmpty ? 'None' : usual)
        .setValue(saved)
        .onChange((value) => {
          answer.setText(answerTo(value));
          if (isFine(value)) save(value.trim());
        }),
    );
}
