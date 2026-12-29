/** A heap that somebody could have typed, and a pretended assistant that finds the tasks in it. */

import type { AiProvider } from '../src/ai/provider.ts';
import { addDays } from '../src/core/dates.ts';
import type { Day } from '../src/core/types.ts';

const THINKS_FOR_MS = 1000;

interface Said {
  words: string;
  title: string;
  step?: string;
  minutes?: number;
  dueInDays?: number;
}

const SAID: readonly Said[] = [
  { words: 'the boiler makes that noise again, someone has to look at it', title: 'Get the boiler looked at', step: 'Find the number on the last invoice.', minutes: 10 },
  { words: 'send the photos to Aunt Rosa before her birthday', title: 'Send the photos to Aunt Rosa', step: 'Pick five photos.', minutes: 20, dueInDays: 9 },
  { words: 'library books!!', title: 'Return the library books', step: 'Put them beside the door.', dueInDays: 3 },
  { words: 'I still owe Ben for the train', title: 'Pay Ben back for the train', minutes: 5 },
  { words: 'the form for the school trip', title: 'Fill in the form for the school trip', step: 'Look for it in the blue folder.', minutes: 15, dueInDays: 5 },
  { words: 'ask at work whether I can have the Friday off', title: 'Ask for the Friday off' },
  { words: 'new batteries for the smoke alarm', title: 'Buy batteries for the smoke alarm, the square ones that few shops have', minutes: 30 },
];

/** Further things to do, for a long list. */
const ROOMS = ['kitchen', 'hall', 'bathroom', 'cellar', 'balcony', 'study', 'attic', 'garage'];
const CHORES = ['tidy', 'paint', 'measure'];
const MORE: readonly Said[] = CHORES.flatMap((chore) =>
  ROOMS.map((room) => ({ words: `${chore} the ${room}`, title: `${chore.charAt(0).toUpperCase()}${chore.slice(1)} the ${room}` })),
);

/** `wanted` is how many tasks are found, or `fails`. */
export function pretendedHeap(wanted: string, today: Day): { text: string; assistant: AiProvider } {
  const hasFailed = wanted === 'fails';
  const said = [...SAID, ...MORE].slice(0, hasFailed ? SAID.length : Number(wanted));
  const text = ['I am so tired of all this', ...said.map(({ words }) => words)].join('\n');
  const tasks = said.map(({ words, dueInDays, ...task }) => ({ ...task, from: [words], ...(dueInDays && { due: addDays(today, dueInDays) }) }));
  const complete = async () => {
    await new Promise((resolve) => setTimeout(resolve, THINKS_FOR_MS));
    if (hasFailed) throw new Error('The pretended assistant is away.');
    return JSON.stringify({ tasks });
  };
  return { text, assistant: { id: 'anthropic', complete } };
}
