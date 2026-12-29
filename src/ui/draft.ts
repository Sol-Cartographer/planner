/** Saves a thought. False when that could not be done, and it may throw as well. */
type Save = (thought: string) => Promise<boolean>;

/**
 * The thought that is being typed: one for every place where a thought is caught, in whatever tab. The device keeps it
 * until it is saved, so whatever goes wrong loses none and doubles one at most. A heap is kept in one of its own.
 */
export class Draft {
  private readonly keep: (words: string) => void;
  private readonly followers = new Set<(text: string) => void>();
  /** The thoughts that are being saved just now. */
  private readonly caught = new Set<{ thought: string }>();
  private typed: string;

  /** `kept` is what the device has from before. `keep` has it keep something else, or nothing when that is empty. */
  constructor(kept: string, keep: (words: string) => void) {
    this.typed = kept;
    this.keep = keep;
  }

  /** What stands in the field. */
  get text(): string {
    return this.typed;
  }

  /** Tells what stands in the field, now and whenever it changes, until what this returns is called. */
  follow(tell: (text: string) => void): () => void {
    this.followers.add(tell);
    tell(this.typed);
    return () => {
      this.followers.delete(tell);
    };
  }

  type(text: string): void {
    this.typed = text;
    const beingSaved = [...this.caught].map(({ thought }) => thought);
    this.keep(inOneLine([...beingSaved, text]));
    for (const tell of this.followers) tell(text);
  }

  /** Has what stands in the field saved. The field is empty at once. */
  saveTyped(save: Save): Promise<boolean> {
    const thought = this.typed;
    this.typed = '';
    return this.saveThought(thought, save);
  }

  /** Has a thought saved. When that fails it stands in the field, before what was typed there since. */
  async saveThought(thought: string, save: Save): Promise<boolean> {
    const caught = { thought };
    this.caught.add(caught);
    this.type(this.typed);
    const isSaved = await save(thought).catch(() => false);
    this.caught.delete(caught);
    this.type(isSaved ? this.typed : inOneLine([thought, this.typed]));
    return isSaved;
  }
}

/** Several thoughts in a field that has one line. */
function inOneLine(thoughts: readonly string[]): string {
  return thoughts.filter((thought) => thought.trim() !== '').join(' · ');
}
