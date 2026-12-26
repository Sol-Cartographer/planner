/** Assistants to test with. */

import type { AiProvider } from '../../src/ai/provider.ts';
import { settle } from './sessions.ts';

/** An assistant that is asked and answers only when a test says so, with tasks of these titles. */
export function slowAssistant() {
  const asked: Array<(reply: string) => void> = [];
  const assistant: AiProvider = { id: 'local', complete: () => new Promise((resolve) => asked.push(resolve)) };
  const answer = async (...titles: string[]) => {
    asked.shift()?.(JSON.stringify(titles.map((title) => ({ title }))));
    await settle();
  };
  return { assistant, answer };
}
