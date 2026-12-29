/**
 * Claude, through Anthropic's Messages API.
 *
 * No thinking or effort settings are sent. Which values are accepted differs
 * from model to model, and the defaults work on all of them, so the user can
 * name any Claude model. On models that think by default, thinking counts
 * against `max_tokens`, so callers should leave room for it.
 */

import { isRecord } from './json.ts';
import type { JsonRecord } from './json.ts';
import type { AiProvider, AiSettings, CompletionRequest, PostJson } from './provider.ts';
import { cutOffError, declinedError, emptyReplyError, requireSetting, send } from './transport.ts';

const PROVIDER_NAME = 'Anthropic';
const MESSAGES_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2026-10-21';

const MISSING_KEY = 'Add your Anthropic API key in the Focus settings.';
const MISSING_MODEL = 'Choose a Claude model in the Focus settings.';

/** Creates the provider that sends completions to Claude with the user's own Anthropic key. */
export function createAnthropicProvider(settings: AiSettings, postJson: PostJson): AiProvider {
  return {
    id: 'anthropic',
    async complete(request: CompletionRequest): Promise<string> {
      const apiKey = requireSetting(settings.apiKey, MISSING_KEY);
      const model = requireSetting(settings.model, MISSING_MODEL);
      const reply = await send(postJson, {
        providerName: PROVIDER_NAME,
        url: MESSAGES_URL,
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': API_VERSION,
        },
        body: messagesBody(model, request),
        apiKey,
        longestWaitMs: request.longestWaitMs,
      });
      return replyText(reply);
    },
  };
}

function messagesBody(model: string, request: CompletionRequest): JsonRecord {
  return {
    model,
    max_tokens: request.maxTokens,
    system: request.system,
    messages: [{ role: 'user', content: request.user }],
  };
}

/** Joins the reply's text blocks, read by type because a reply can open with thinking blocks. */
function replyText(reply: JsonRecord): string {
  if (reply.stop_reason === 'refusal') throw declinedError(PROVIDER_NAME);
  const text = textBlocks(reply.content).join('').trim();
  if (text !== '') return text;
  throw reply.stop_reason === 'max_tokens'
    ? cutOffError(PROVIDER_NAME)
    : emptyReplyError(PROVIDER_NAME);
}

function textBlocks(content: unknown): string[] {
  if (!Array.isArray(content)) return [];
  return content.flatMap((block: unknown) =>
    isRecord(block) && block.type === 'text' && typeof block.text === 'string' ? [block.text] : [],
  );
}
