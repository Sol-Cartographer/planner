import type { Files } from './files.ts';

type Change = (text: string | null) => string | null;

/** What a file says right before it is written, null when it is new, and what it is to say. */
interface Writing {
  before: string | null;
  after: string;
}

/** What is being written, by the path of its file in the vault. */
export type Writings = Record<string, Writing>;

/**
 * What is being written into files just now. A file is emptied before it is written, so an app that ends in between takes
 * all of it along. The device keeps it until it is written, and what it still has at the next start was cut off that way.
 */
export class HalfWritten {
  private readonly writings: Writings;
  private readonly keep: (writings: Writings | null) => void;

  /** `kept` is what the device has from before. `keep` has it keep something else, or nothing. It may fail. */
  constructor(kept: Writings | null, keep: (writings: Writings | null) => void) {
    this.writings = { ...kept };
    this.keep = keep;
  }

  /** The same files, with a copy kept of whatever is being written into them. */
  guarded(files: Files, pathInVault: (path: string) => string): Files {
    return {
      list: (folder) => files.list(folder),
      read: (path) => files.read(path),
      change: (path, change) => this.keptWhile(pathInVault(path), change, (changeIt) => files.change(path, changeIt)),
      move: (from, to) => files.move(from, to),
      trash: (path) => files.trash(path),
      remove: (path) => files.remove(path),
    };
  }

  /** Writes what was cut off, unless the file is gone or says something else by now. These files go by their path in the vault. */
  async finish(files: Pick<Files, 'change'>): Promise<void> {
    for (const [path, { before, after }] of Object.entries(this.writings)) {
      // One that was emptied, or written in part, says how the new text begins.
      const isCutOff = (text: string | null) => text !== null && (text === before || after.startsWith(text));
      try {
        await files.change(path, (text) => (isCutOff(text) ? after : null));
        this.set(path, null);
      } catch {
        // It cannot be written just now, so it is tried again at the next start.
      }
    }
  }

  private async keptWhile<T>(path: string, change: Change, write: (change: Change) => Promise<T>): Promise<T> {
    const writing: Writing = { before: null, after: '' };
    const changeIt: Change = (before) => {
      const after = change(before);
      if (after !== null && after !== before) this.set(path, Object.assign(writing, { before, after }));
      return after;
    };
    try {
      return await write(changeIt);
    } finally {
      // The next change of the same file may be under way already.
      if (this.writings[path] === writing) this.set(path, null);
    }
  }

  private set(path: string, writing: Writing | null): void {
    if (writing) this.writings[path] = writing;
    else delete this.writings[path];
    try {
      // First nothing, because a device that is full goes on keeping what it had.
      this.keep(null);
      if (Object.keys(this.writings).length > 0) this.keep(this.writings);
    } catch {
      // The copy is there for the worst case, and doing without it is no reason not to write.
    }
  }
}
