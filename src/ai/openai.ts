/**
 * OpenAI's Chat Completions API, and any server that speaks the same protocol.
 *
 * The `local` provider is the same request sent to the user's own machine (for
 * example Ollama), where a key is optional. The two differ in a few names:
 * OpenAI has replaced the `system` role with `developer` and `max_tokens` with
 * `max_completion_tokens`, while local servers document only the older names.
 * On reasoning models the token limit also covers reasoning, so callers should
 * leave room for it.
 */

import { firstRecord, isRecord } from './json.ts';
import type { JsonRecord } from './json.ts';
import type {
  AiError,
  AiProvider,
  AiSettings,
  CompletionRequest,
  PostJson,
  ProviderId,
} from './provider.ts';
import { cutOffError, declinedError, emptyReplyError, requireSetting, send } from './transport.ts';

const OPENAI_BASE_URL = 'https://api.openai.com/v1';
const CHAT_COMPLETIONS_PATH = '/chat/completions';

const MISSING_OPENAI_KEY = 'Add your OpenAI API key in the Focus settings.';
const MISSING_OPENAI_MODEL = 'Choose an OpenAI model in the Focus settings.';
const MISSING_LOCAL_URL = 'Add the address of your local model server in the Focus settings.';
const MISSING_LOCAL_MODEL = 'Choose which local model to use in the Focus settings.';

/** The names that differ between OpenAI itself and servers that copy its older protocol. */
interface Dialect {
  id: ProviderId;
  providerName: string;
  instructionsRole: 'developer' | 'system';
  maxTokensField: 'max_completion_tokens' | 'max_tokens';
}

const OPENAI_DIALECT: Dialect = {
  id: 'openai',
  providerName: 'OpenAI',
  instructionsRole: 'developer',
  maxTokensField: 'max_completion_tokens',
};

const LOCAL_DIALECT: Dialect = {
  id: 'local',
  providerName: 'your local model',
  instructionsRole: 'system',
  maxTokensField: 'max_tokens',
};

/** Where one completion goes and how it signs in; checked afresh for each completion. */
interface Target {
  baseUrl: string;
  /** Empty when no key is sent. */
  apiKey: string;
  model: string;
}

/** Creates the provider that sends completions to OpenAI with the user's own key. */
export function createOpenAiProvider(settings: AiSettings, postJson: PostJson): AiProvider {
  return chatProvider(OPENAI_DIALECT, postJson, () => ({
    baseUrl: OPENAI_BASE_URL,
    apiKey: requireSetting(settings.apiKey, MISSING_OPENAI_KEY),
    model: requireSetting(settings.model, MISSING_OPENAI_MODEL),
  }));
}

/**
 * Creates the provider for an OpenAI-compatible server at `settings.baseUrl`,
 * such as Ollama. The key is sent only when the user has entered one.
 */
export function createLocalProvider(settings: AiSettings, postJson: PostJson): AiProvider {
  return chatProvider(LOCAL_DIALECT, postJson, () => ({
    baseUrl: withoutTrailingSlashes(requireSetting(settings.baseUrl, MISSING_LOCAL_URL)),
    apiKey: settings.apiKey.trim(),
    model: requireSetting(settings.model, MISSING_LOCAL_MODEL),
  }));
}

function chatProvider(
  dialect: Dialect,
  postJson: PostJson,
  resolveTarget: () => Target,
): AiProvider {
  return {
    id: dialect.id,
    async complete(request: CompletionRequest): Promise<string> {
      const target = resolveTarget();
      const reply = await send(postJson, {
        providerName: dialect.providerName,
        url: `${target.baseUrl}${CHAT_COMPLETIONS_PATH}`,
        headers: requestHeaders(target.apiKey),
        body: chatBody(dialect, target.model, request),
        apiKey: target.apiKey,
        longestWaitMs: request.longestWaitMs,
      });
      return replyText(dialect.providerName, reply);
    },
  };
}

function requestHeaders(apiKey: string): Record<string, string> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (apiKey !== '') headers.authorization = `Bearer ${apiKey}`;
  return headers;
}

function chatBody(dialect: Dialect, model: string, request: CompletionRequest): JsonRecord {
  return {
    model,
    messages: [
      { role: dialect.instructionsRole, content: request.system },
      { role: 'user', content: request.user },
    ],
    [dialect.maxTokensField]: request.maxTokens,
  };
}

function replyText(providerName: string, reply: JsonRecord): string {
  const choice = firstRecord(reply.choices);
  const message: JsonRecord = choice !== null && isRecord(choice.message) ? choice.message : {};
  if (isNonEmptyString(message.refusal)) throw declinedError(providerName);
  const text = typeof message.content === 'string' ? message.content.trim() : '';
  if (text !== '') return text;
  throw noTextError(providerName, choice?.finish_reason);
}

function noTextError(providerName: string, finishReason: unknown): AiError {
  if (finishReason === 'length') return cutOffError(providerName);
  if (finishReason === 'content_filter') return declinedError(providerName);
  return emptyReplyError(providerName);
}

function isNonEmptyString(value: unknown): boolean {
  return typeof value === 'string' && value.trim() !== '';
}

function withoutTrailingSlashes(url: string): string {
  return url.replace(/\/+$/, '');
}
