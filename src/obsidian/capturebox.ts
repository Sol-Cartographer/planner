import { Modal, Setting } from 'obsidian';
import type { App } from 'obsidian';

const NOTHING_TO_DECIDE = 'It becomes a task. There is nothing to decide now.';
const NOT_SAVED_YET = 'These words are not saved yet.';
const NOT_SAVED = 'That could not be saved just now. Your words are still here.';

/** A one-field box for catching a thought from anywhere in Obsidian. It closes once the thought is saved; closed before that, it hands it on. */
export class CaptureBox extends Modal {
  private readonly save: (thought: string) => Promise<boolean>;
  private readonly handOn: (thought: string) => void;
  private thought: string;
  /** Whether the last try to save worked. The box can be closed while it is still trying. */
  private saved: Promise<boolean> = Promise.resolve(false);

  /** `save` answers false when nothing was saved. `unsaved` is what the box begins with. */
  constructor(app: App, save: (thought: string) => Promise<boolean>, handOn: (thought: string) => void, unsaved: string) {
    super(app);
    this.save = save;
    this.handOn = handOn;
    this.thought = unsaved;
  }

  override onOpen(): void {
    const setting = new Setting(this.contentEl).setDesc(this.thought === '' ? NOTHING_TO_DECIDE : NOT_SAVED_YET);
    let isSaving = false;
    const trySave = async () => {
      // With an assistant this takes a while, and a second Enter must not make a second task.
      if (isSaving) return;
      isSaving = true;
      setting.setDesc('Saving…');
      this.saved = this.save(this.thought);
      const isSaved = await this.saved;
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
    void this.saved.then((isSaved) => {
      if (!isSaved && this.thought.trim() !== '') this.handOn(this.thought);
    });
  }
}
