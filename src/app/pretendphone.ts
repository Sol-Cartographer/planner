/** A phone that is only pretended, for tests and for looking at the app in a browser. */

import type { MemoryFiles } from '../store/memoryfiles.ts';
import type { Phone, PhoneCall, PhoneCalls } from './phone.ts';

type Answers = { [Name in PhoneCall]: (...input: Parameters<PhoneCalls[Name]>) => Promise<ReturnType<PhoneCalls[Name]>> };

function answersOver(files: MemoryFiles): Answers {
  return {
    'files.list': ({ folder }) => files.list(folder),
    'files.read': ({ path }) => files.read(path),
    'files.swap': async ({ path, was, now }) => {
      const is = await files.change(path, (text) => (text === was ? now : null));
      return is === now ? { done: true } : { done: false, is };
    },
    'files.move': ({ from, to }) => files.move(from, to),
    'files.trash': ({ path }) => files.trash(path),
    'files.remove': ({ path }) => files.remove(path),
  };
}

export class PretendPhone implements Phone {
  private readonly answers: Answers;

  constructor(files: MemoryFiles) {
    this.answers = answersOver(files);
  }

  /** What crosses to a real phone is JSON, so here too nothing else gets through. */
  async ask<Name extends PhoneCall>(name: Name, ...input: Parameters<PhoneCalls[Name]>): Promise<ReturnType<PhoneCalls[Name]>> {
    const answer = await this.answers[name](...(structuredClone(input) as Parameters<PhoneCalls[Name]>));
    return structuredClone(answer);
  }
}
