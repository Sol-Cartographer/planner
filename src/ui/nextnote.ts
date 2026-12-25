import { nextNoteText, nextUp } from '../core/next.ts';
import type { Store } from '../store/store.ts';
import type { SessionState } from './sessionstate.ts';

/** Keeps up the note that says what is next. It is a convenience, so a write that fails is passed over in silence. */
export class NextNote {
  private readonly store: Store;
  private text: string | null = null;
  private saved: Promise<void> = Promise.resolve();

  constructor(store: Store) {
    this.store = store;
  }

  keepUp({ run, position, tasks, today }: SessionState): void {
    const text = nextNoteText(nextUp(run, position, tasks, today));
    if (text === this.text) return;
    this.text = text;
    // Each write waits for the one before, so that two quick changes cannot land out of order.
    this.saved = this.saved.then(() => this.store.saveNext(text)).catch(() => undefined);
  }
}
