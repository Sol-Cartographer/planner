/**
 * The parts of a completion that every provider does the same way: check that
 * a setting is filled in, send the request, wait for the answer only so long,
 * and turn anything that goes wrong into an `AiError` in plain words.
 *
 * The user's key never appears in an error message: every detail that comes
 * from outside (a thrown error, a provider's own message) is passed through
 * `tidy`, which removes it.
 */

import { isRecord } from './json.ts';
import type { JsonRecord } from './json.ts';
import { AiError } from './provider.ts';
import type { PostJson } from './provider.ts';

/** How long an answer may take, unless the request says otherwise. The person who asked is waiting as well, and everything works without one. */
const LONGEST_WAIT_MS = 20_000;
const HIDDEN_KEY = '[key hidden]';
const MAX_DETAIL_LENGTH = 300;
const ELLIPSIS = '…';

/** One outgoing request. The key is named separately, to be kept out of error messages. */
export interface OutgoingRequest {
  /** The provider as named to the user mid-sentence: "Anthropic", or "your local model". */
  providerName: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
  /** The user's key, or an empty string when none is sent. */
  apiKey: string;
  longestWaitMs: number | undefined;
}

/** Returns the setting trimmed, or throws an `AiError` saying `messageWhenMissing` when blank. */
export function requireSetting(value: string, messageWhenMissing: string): string {
  const trimmed = value.trim();
  if (trimmed === '') throw new AiError(messageWhenMissing);
  return trimmed;
}

/**
 * Sends the request and returns the provider's reply as an unchecked object.
 * Throws `AiError` when the request fails, the reply is not an object, or the
 * reply is the provider's error report.
 */
export async function send(postJson: PostJson, request: OutgoingRequest): Promise<JsonRecord> {
  const { providerName, apiKey } = request;
  const reply = await post(postJson, request);
  if (!isRecord(reply)) {
    throw new AiError(`The reply from ${providerName} could not be read.`);
  }
  const reported = reportedError(reply);
  if (reported !== null) {
    throw new AiError(withDetail(`An error came back from ${providerName}`, reported, apiKey));
  }
  return reply;
}

/** The error for a reply that held no text at all. */
export function emptyReplyError(providerName: string): AiError {
  return new AiError(`The reply from ${providerName} was empty. Please try again.`);
}

/** The error for a reply that used up its token limit before any text arrived. */
export function cutOffError(providerName: string): AiError {
  return new AiError(
    `The reply from ${providerName} was cut off before any text arrived. ` +
      'Try again, or choose a different model.',
  );
}

/** The error for a request the model or its safety filter would not answer. */
export function declinedError(providerName: string): AiError {
  return new AiError(`The request was declined by ${providerName}.`);
}

/**
 * Calls `postJson`, rewording a failure. The original error is not attached as
 * `cause`, because it can carry the request headers and with them the key.
 */
async function post(postJson: PostJson, request: OutgoingRequest): Promise<unknown> {
  try {
    return await inTime(postJson(request.url, request.headers, request.body), request.longestWaitMs);
  } catch (error) {
    const detail = error instanceof Error ? error.message : '';
    throw new AiError(
      withDetail(`The request to ${request.providerName} failed`, detail, request.apiKey),
    );
  }
}

/** The answer, or an error once it has taken too long. */
function inTime<T>(answer: Promise<T>, longestWaitMs = LONGEST_WAIT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const tooLate = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('there was no answer in time')), longestWaitMs);
  });
  return Promise.race([answer, tooLate]).finally(() => clearTimeout(timer));
}

/**
 * The provider's own error message when the reply is an error report, an empty
 * string when it reports an error without a message, and null when it is not
 * an error. Anthropic, OpenAI and Gemini all use `{ "error": { "message" } }`;
 * some local servers send `{ "error": "..." }`.
 */
function reportedError(reply: JsonRecord): string | null {
  const error = reply.error;
  if (typeof error === 'string') return error;
  if (!isRecord(error)) return null;
  return typeof error.message === 'string' ? error.message : '';
}

function withDetail(summary: string, detail: string, apiKey: string): string {
  const tidied = tidy(detail, apiKey);
  return tidied === '' ? `${summary}.` : `${summary}: ${tidied}`;
}

/** Makes outside text safe and short enough to show: no key, one line, bounded length. */
function tidy(detail: string, apiKey: string): string {
  const oneLine = withoutKey(detail, apiKey).replace(/\s+/g, ' ').trim();
  if (oneLine.length <= MAX_DETAIL_LENGTH) return oneLine;
  return `${oneLine.slice(0, MAX_DETAIL_LENGTH)}${ELLIPSIS}`;
}

function withoutKey(text: string, apiKey: string): string {
  return apiKey === '' ? text : text.split(apiKey).join(HIDDEN_KEY);
}
