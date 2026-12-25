/** The few things Focus does with files. Paths are relative to the Focus folder: `tasks/Call mum.md`. */
export interface Files {
  /** The path of every note (`.md`) under this folder, at any depth, in order of name; empty when there is no such folder. */
  list(folder: string): Promise<string[]>;
  /** The text of a file, or null when there is none. Rejects when it is there and cannot be read. */
  read(path: string): Promise<string | null>;
  /**
   * Rewrites one file in one step: nothing can come between the reading and the writing. `change` is
   * handed the text, or null when there is no file, and gives the text the file should have; null
   * means leave it. The same text as before is not written. Makes the file and its folders when needed.
   * Returns what the file holds now, or null when there is none.
   */
  change(path: string, change: (text: string | null) => string | null): Promise<string | null>;
  /** Moves a file, with links to it kept where the place knows of links. False, and nothing done, when there is no such file or one is already there. */
  move(from: string, to: string): Promise<boolean>;
  /** Puts a file in the trash, where the person can find it. False when there is none. */
  trash(path: string): Promise<boolean>;
  /** Removes a file outright: only for Focus's own bookkeeping. Nothing happens when there is none. */
  remove(path: string): Promise<void>;
}
