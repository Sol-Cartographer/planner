/**
 * Which task is which while notes are renamed: a sheet that is open, or a save that is on its way, still knows its task
 * by an older name.
 */
export class TaskNames {
  /** The number of a task, by every name its note has had. */
  private readonly numbers = new Map<string, number>();
  private last = 0;

  numberOf(name: string): number {
    return this.numbers.get(name) ?? this.renumber(name);
  }

  renamed(from: string, to: string): void {
    this.numbers.set(to, this.numberOf(from));
  }

  /** Has this name mean another task from now on than the one that may have had it before. */
  renumber(name: string): number {
    this.last += 1;
    this.numbers.set(name, this.last);
    return this.last;
  }

  /** For a note that was put back: its name means the task that had this number again. */
  restore(name: string, number: number): void {
    this.numbers.set(name, number);
  }
}
