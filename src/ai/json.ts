/**
 * Reading JSON that Focus did not write: provider responses and model replies.
 *
 * Nothing here trusts its input. Callers narrow a value step by step with
 * `isRecord` before reading a field from it.
 */

import { AiError } from './provider.ts';

/** A JSON object whose fields have not been checked yet. */
export type JsonRecord = Record<string, unknown>;

const FENCED_BLOCK = /```[a-zA-Z]*\s*([\s\S]*?)```/g;

const UNREADABLE_REPLY =
  'The reply from the model was not in a form Focus could read. Please try again.';

const BRACKET_PAIRS: ReadonlyArray<readonly [open: string, close: string]> = [
  ['{', '}'],
  ['[', ']'],
];

/** True for a JSON object: not null, not an array, not a primitive. */
export function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The first element of an array when that element is an object; null for anything else. */
export function firstRecord(value: unknown): JsonRecord | null {
  if (!Array.isArray(value)) return null;
  const first: unknown = value[0];
  return isRecord(first) ? first : null;
}

/**
 * Parses a model reply that should be JSON but may be wrapped in a code fence
 * or surrounded by prose. Throws `AiError` when no part of the reply parses.
 */
export function extractJson(text: string): unknown {
  for (const candidate of jsonCandidates(text)) {
    const parsed = tryParse(candidate);
    if (parsed.ok) return parsed.value;
  }
  throw new AiError(UNREADABLE_REPLY);
}

/** The pieces of a reply worth trying to parse, most likely first. */
function jsonCandidates(text: string): string[] {
  return [text.trim(), ...fencedBlocks(text), ...bracketedSpans(text)];
}

function fencedBlocks(text: string): string[] {
  return Array.from(text.matchAll(FENCED_BLOCK), (match) => (match[1] ?? '').trim());
}

/** The widest `{...}` and `[...]` stretches of the text, the one that starts earlier first. */
function bracketedSpans(text: string): string[] {
  return BRACKET_PAIRS.map(([open, close]) => ({
    start: text.indexOf(open),
    end: text.lastIndexOf(close),
  }))
    .filter((span) => span.start !== -1 && span.end > span.start)
    .sort((a, b) => a.start - b.start)
    .map((span) => text.slice(span.start, span.end + 1));
}

function tryParse(candidate: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(candidate) as unknown };
  } catch {
    return { ok: false };
  }
}
