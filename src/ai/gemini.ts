/**
 * Gemini, through the Gemini API's `generateContent` method.
 *
 * The key travels in the `x-goog-api-key` header, never in the URL, so it
 * cannot end up in a log of requested addresses. Thinking counts against
 * `maxOutputTokens`, so callers should leave room for it.
 */

import { firstRecord, isRecord } from './json.ts';
import type { JsonRecord } from './json.ts';
import type {
  AiError,
  AiProvider,
  AiSettings,
  CompletionRequest,
  PostJson,
} from './provider.ts';
import { cutOffError, declinedError, emptyReplyError, requireSetting, send } from './transport.ts';

const PROVIDER_NAME = 'Gemini';
const MODELS_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const GENERATE_METHOD = ':generateContent';

const MISSING_KEY = 'Add your Gemini API key in the Focus settings.';
const MISSING_MODEL = 'Choose a Gemini model in the Focus settings.';

const FINISH_OUT_OF_TOKENS = 'MAX_TOKENS';

/** Finish reasons that mean a filter stopped the reply, not the model. */
const BLOCKED_FINISH_REASONS: ReadonlySet<unknown> = new Set([
  'SAFETY',
  'RECITATION',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
]);

/** Creates the provider that sends completions to Gemini with the user's own key. */
export function createGeminiProvider(settings: AiSettings, postJson: PostJson): AiProvider {
  return {
    id: 'gemini',
    async complete(request: CompletionRequest): Promise<string> {
      const apiKey = requireSetting(settings.apiKey, MISSING_KEY);
      const model = requireSetting(settings.model, MISSING_MODEL);
      const reply = await send(postJson, {
        providerName: PROVIDER_NAME,
        url: `${MODELS_URL}/${encodeURIComponent(model)}${GENERATE_METHOD}`,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: generateBody(request),
        apiKey,
        longestWaitMs: request.longestWaitMs,
      });
      return replyText(reply);
    },
  };
}

function generateBody(request: CompletionRequest): JsonRecord {
  return {
    systemInstruction: { parts: [{ text: request.system }] },
    contents: [{ role: 'user', parts: [{ text: request.user }] }],
    generationConfig: { maxOutputTokens: request.maxTokens },
  };
}

function replyText(reply: JsonRecord): string {
  if (promptWasBlocked(reply)) throw declinedError(PROVIDER_NAME);
  const candidate = firstRecord(reply.candidates);
  const text = candidate === null ? '' : answerParts(candidate.content).join('').trim();
  if (text !== '') return text;
  throw noTextError(candidate?.finishReason);
}

/** A blocked prompt comes back with a reason and no candidates. */
function promptWasBlocked(reply: JsonRecord): boolean {
  const feedback = reply.promptFeedback;
  return isRecord(feedback) && typeof feedback.blockReason === 'string';
}

/** The text of the answer, leaving out any parts marked as the model's thoughts. */
function answerParts(content: unknown): string[] {
  if (!isRecord(content) || !Array.isArray(content.parts)) return [];
  return content.parts.flatMap((part: unknown) =>
    isRecord(part) && part.thought !== true && typeof part.text === 'string' ? [part.text] : [],
  );
}

function noTextError(finishReason: unknown): AiError {
  if (finishReason === FINISH_OUT_OF_TOKENS) return cutOffError(PROVIDER_NAME);
  if (BLOCKED_FINISH_REASONS.has(finishReason)) return declinedError(PROVIDER_NAME);
  return emptyReplyError(PROVIDER_NAME);
}
