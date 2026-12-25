import { Modal, Setting } from 'obsidian';
import type { App, TextComponent } from 'obsidian';

import type { Draft } from '../ui/draft.ts';

const NOTHING_TO_DECIDE = 'It becomes a task. There is nothing to decide now.';
const NOT_SAVED_YET = 'These words are not saved yet.';
const NOT_SAVED = 'That could not be saved just now. Your words are still here.';

/** A one-field box for catching a thought from anywhere in Obsidian. What is typed there is the draft, so closing it loses nothing. */
export class CaptureBox extends Modal {
  private readonly draft: Draft;
  private readonly save: (thought: string) => Promise<boolean>;

  /** `save` answers false when nothing was saved. */
  constructor(app: App, draft: Draft, save: (thought: string) => Promise<boolean>) {
    super(app);
    this.draft = draft;
    this.save = save;
  }

  override onOpen(): void {
    const { draft } = this;
    const setting = new Setting(this.contentEl).setDesc(draft.text === '' ? NOTHING_TO_DECIDE : NOT_SAVED_YET);
    let field!: TextComponent;
    let isSaving = false;
    const trySave = async () => {
      // The field is empty by then, and a second Enter would close the box before it is known how the first one went.
      if (isSaving) return;
      isSaving = true;
      setting.setDesc('Saving…');
      const saving = draft.saveTyped(this.save);
      field.setValue(draft.text);
      const isSaved = await saving;
      field.setValue(draft.text);
      isSaving = false;
      if (isSaved) this.close();
      else setting.setDesc(NOT_SAVED);
    };

    this.setTitle('Catch a thought');
    setting
      .addText((text) => {
        field = text.setPlaceholder('Anything on your mind').setValue(draft.text).onChange((value) => draft.type(value));
        text.inputEl.addEventListener('keydown', (event) => {
          if (event.key === 'Enter') void trySave();
        });
        window.setTimeout(() => text.inputEl.focus());
      })
      .addButton((button) => button.setButtonText('Save').setCta().onClick(trySave));
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}
