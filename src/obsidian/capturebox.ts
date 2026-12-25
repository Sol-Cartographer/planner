import { Modal, Setting } from 'obsidian';
import type { App } from 'obsidian';

const NOTHING_TO_DECIDE = 'It becomes a task. There is nothing to decide now.';
const NOT_SAVED = 'That could not be saved just now. Your words are still here.';

/** A one-field box for catching a thought from anywhere in Obsidian. It stays open until the thought is saved. */
export class CaptureBox extends Modal {
  private readonly save: (thought: string) => Promise<boolean>;
  private thought: string;

  /** `save` answers false when nothing was saved. `unsaved` is a thought that has met with that already. */
  constructor(app: App, save: (thought: string) => Promise<boolean>, unsaved = '') {
    super(app);
    this.save = save;
    this.thought = unsaved;
  }

  override onOpen(): void {
    const setting = new Setting(this.contentEl).setDesc(this.thought === '' ? NOTHING_TO_DECIDE : NOT_SAVED);
    let isSaving = false;
    const trySave = async () => {
      // With an assistant this takes a while, and a second Enter must not make a second task.
      if (isSaving) return;
      isSaving = true;
      setting.setDesc('Saving…');
      const isSaved = await this.save(this.thought);
      isSaving = false;
      if (isSaved) this.close();
      else setting.setDesc(NOT_SAVED);
    };

    this.setTitle('Catch a thought');
    setting
      .addText((text) => {
        text.setPlaceholder('Anything on your mind').setValue(this.thought);
        text.onChange((value) => (this.thought = value));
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
