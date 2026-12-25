/**
 * Which task is which while notes are renamed: a sheet that is open, or a save that is on its way, still knows its task
 * by an older name.
 */
export class TaskNames {
  /** The number of a task, by every name its note has had. */
  private readonly numbers = new Map<string, number>();
  private last = 0;

  numberOf(name: string): number {
    const number = this.numbers.get(name) ?? (this.last += 1);
    this.numbers.set(name, number);
    return number;
  }

  renamed(from: string, to: string): void {
    this.numbers.set(to, this.numberOf(from));
  }

  /** For a new note, which may have a name that another had before. */
  isNew(name: string): void {
    this.numbers.delete(name);
  }
}
