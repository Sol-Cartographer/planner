import { leftOver } from '../core/heap.ts';
import type { HeapTask } from '../core/heap.ts';
import type { Draft } from './draft.ts';

type Words = Pick<HeapTask, 'from'>;

/** The text of a heap while tasks are taken out of it, and put back. Somebody can go on typing in its field meanwhile. */
export class HeapText {
  private readonly field: Draft;
  private readonly whole: string;
  private out: Words[] = [];
  private left: string;
  private isTypedIn = false;

  constructor(field: Draft) {
    this.field = field;
    this.whole = field.text;
    this.left = field.text;
  }

  takeOut(task: Words): void {
    this.out.push(task);
    this.show(() => leftOver(this.field.text, [task]));
  }

  putBack(task: Words): void {
    this.out = this.out.filter((other) => other !== task);
    this.show(() => inLines([this.field.text, ...task.from]));
  }

  /** What is left is worked out from the whole, because tasks can share words. Once something else was typed, only from what stands there. */
  private show(leftNow: () => string): void {
    this.isTypedIn ||= this.field.text !== this.left;
    if (this.isTypedIn) this.left = leftNow();
    else this.left = this.out.length === 0 ? this.whole : leftOver(this.whole, this.out);
    this.field.type(this.left);
  }
}

export function inLines(texts: readonly string[]): string {
  return texts.filter((text) => text.trim() !== '').join('\n');
}
