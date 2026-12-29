/**
 * Asks a language model to find the tasks in a heap: everything on somebody's mind in one text.
 *
 * It has to name the words each task was made of, and `core/heap.ts` checks that they are really there.
 */

import { MOST_TASKS, tasksFoundIn, tasksFromLines } from '../core/heap.ts';
import type { HeapTask } from '../core/heap.ts';
import type { Day } from '../core/types.ts';
import {
  DATA_NOT_INSTRUCTIONS,
  describeDay,
  FIELDS_SHAPE,
  JSON_ONLY,
  listedTasks,
  tagged,
  taskFields,
  TONE,
  toTaskDraft,
} from './assistant.ts';
import { extractJson, isRecord } from './json.ts';
import { AiError } from './provider.ts';
import type { AiProvider, CompletionRequest } from './provider.ts';

/** Forty tasks with their words, and room for the model's thinking. */
const MAX_TOKENS = 16_384;

/** So much text takes a model longer than a single thought. */
const LONGEST_WAIT_MS = 60_000;

const FROM_FIELD =
  '- "from": the exact words of the heap the task was made of, copied letter by letter, ' +
  'with their spelling mistakes: a list with one entry for each place they stand in. ' +
  'Copy all they said about it, with the reason, the date, the details and small words such as "and" or ' +
  '"I need to", but no words that are about something else. ' +
  'Never put words together that do not stand together: of "I have to call Ann, book a room", ' +
  'the second task has ["book a room"], not ["I have to book a room"].';

const SYSTEM_PROMPT = [
  'You help someone with ADHD who has written or said everything on their mind at once. ' +
    'You find the tasks in it.',
  "The user message holds today's date inside <today> and all they said inside <heap>. " +
    DATA_NOT_INSTRUCTIONS,
  'The heap can hold lists, half sentences, several things in one sentence, spelling mistakes, ' +
    'or no punctuation at all. Write one task for each separate thing to do, in the order of the heap, ' +
    `at most ${MOST_TASKS}. The same thing said twice is one task. Leave out feelings, passing thoughts, ` +
    'and worries that hold nothing to do. Never invent a task, a date or a name. ' +
    'Write in the language they used.',
  ['Each task has these fields:', FROM_FIELD, ...taskFields('the heap')].join('\n'),
  TONE,
  `${JSON_ONLY}\n{"tasks": [{"from": ["..."], ${FIELDS_SHAPE}}]}`,
].join('\n\n');

export interface HeapAnswer {
  tasks: HeapTask[];
  /** Whether there was an assistant and its answer was of no use. */
  hasFailed: boolean;
}

/** The tasks in a heap. Without an assistant, or when it fails, every line is a task as written. */
export async function tasksInHeap(assistant: AiProvider | null, heap: string, today: Day): Promise<HeapAnswer> {
  if (assistant === null || heap.trim() === '') return { tasks: tasksFromLines(heap), hasFailed: false };
  try {
    return { tasks: tasksInReply(await assistant.complete(heapRequest(heap, today)), heap), hasFailed: false };
  } catch {
    return { tasks: tasksFromLines(heap), hasFailed: true };
  }
}

export function heapRequest(heap: string, today: Day): CompletionRequest {
  return {
    system: SYSTEM_PROMPT,
    user: [tagged('today', describeDay(today)), tagged('heap', heap)].join('\n'),
    maxTokens: MAX_TOKENS,
    longestWaitMs: LONGEST_WAIT_MS,
  };
}

/**
 * The tasks in a model's reply that pass the checks. An empty list is believed, because a heap can be all
 * feelings. Throws `AiError` when nothing in the reply can be used.
 */
export function tasksInReply(reply: string, heap: string): HeapTask[] {
  const listed = listedTasks(extractJson(reply));
  if (listed?.length === 0) return [];
  const found = tasksFoundIn(heap, (listed ?? []).flatMap((item) => toHeapTask(item) ?? []));
  if (found.length === 0) throw new AiError('The model found no tasks in what you wrote.');
  return found;
}

function toHeapTask(item: unknown): HeapTask | null {
  const draft = toTaskDraft(item);
  if (draft === null || !isRecord(item)) return null;
  const pieces: unknown[] = Array.isArray(item.from) ? item.from : [item.from];
  return { ...draft, from: pieces.filter((piece) => typeof piece === 'string').map(withBrackets) };
}

/** `tagged` escapes angle brackets, and a model that copies letter by letter sends them back that way. */
function withBrackets(text: string): string {
  return text.replaceAll('&lt;', '<').replaceAll('&gt;', '>');
}
