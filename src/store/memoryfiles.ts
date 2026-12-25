import type { Files } from './files.ts';

/** `write` comes inside a `change`, once the new text is known and before it is kept. */
export type Step = 'list' | 'read' | 'change' | 'write' | 'move' | 'trash' | 'remove';

/** Files held in memory, for tests and the preview. */
export class MemoryFiles implements Files {
  /** Every file by its path. Changing it directly is what the person or another device would do. */
  readonly texts: Map<string, string>;
  /** What went to the trash, in the order it went. */
  readonly trashed: Array<{ path: string; text: string }> = [];
  /** Called before every step: throw to make it fail, or change `texts` to get in between two steps. */
  before: (step: Step, path: string) => void = () => {};

  constructor(texts: Record<string, string> = {}) {
    this.texts = new Map(Object.entries(texts));
  }

  async list(folder: string): Promise<string[]> {
    await this.reach('list', folder);
    return [...this.texts.keys()].filter((path) => path.startsWith(`${folder}/`) && path.endsWith('.md')).sort();
  }

  async read(path: string): Promise<string | null> {
    await this.reach('read', path);
    return this.texts.get(path) ?? null;
  }

  async change(path: string, change: (text: string | null) => string | null): Promise<string | null> {
    await this.reach('change', path);
    const before = this.texts.get(path) ?? null;
    const after = change(before);
    if (after === null || after === before) return before;
    this.before('write', path);
    this.texts.set(path, after);
    return after;
  }

  async move(from: string, to: string): Promise<boolean> {
    await this.reach('move', from);
    const text = this.texts.get(from);
    if (text === undefined || this.texts.has(to)) return false;
    this.texts.delete(from);
    this.texts.set(to, text);
    return true;
  }

  async trash(path: string): Promise<boolean> {
    await this.reach('trash', path);
    const text = this.texts.get(path);
    if (text === undefined) return false;
    this.texts.delete(path);
    this.trashed.push({ path, text });
    return true;
  }

  async remove(path: string): Promise<void> {
    await this.reach('remove', path);
    this.texts.delete(path);
  }

  /** Real files take a moment, and others get their turn meanwhile. Without that, no test could find two actions in each other's way. */
  private async reach(step: Step, path: string): Promise<void> {
    await Promise.resolve();
    this.before(step, path);
  }
}
