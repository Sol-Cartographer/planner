/**
 * Chooses the provider the user has set up, filling in defaults for anything
 * they left blank.
 */

import { createAnthropicProvider } from './anthropic.ts';
import { createGeminiProvider } from './gemini.ts';
import { createLocalProvider, createOpenAiProvider } from './openai.ts';
import type { AiProvider, AiSettings, PostJson, ProviderId } from './provider.ts';

/**
 * The model used when the user has not named one: each provider's small, fast,
 * inexpensive model, since Focus only asks for short structured replies.
 * `local` has no default because it depends on what the user has installed.
 */
export const DEFAULT_MODELS: Record<Exclude<ProviderId, 'none'>, string> = {
  anthropic: 'claude-haiku-5-5',
  openai: 'gpt-6-luna',
  gemini: 'gemini-3.5-flash-lite',
  local: '',
};

/** Where Ollama serves its OpenAI-compatible API on the user's own machine. */
export const DEFAULT_LOCAL_BASE_URL = 'http://localhost:11434/v1';

/** Creates the provider named in `settings`, or returns null when the user has chosen none. */
export function createProvider(settings: AiSettings, postJson: PostJson): AiProvider | null {
  switch (settings.provider) {
    case 'none':
      return null;
    case 'anthropic':
      return createAnthropicProvider(withDefaultModel(settings, 'anthropic'), postJson);
    case 'openai':
      return createOpenAiProvider(withDefaultModel(settings, 'openai'), postJson);
    case 'gemini':
      return createGeminiProvider(withDefaultModel(settings, 'gemini'), postJson);
    case 'local':
      return createLocalProvider(withDefaultBaseUrl(withDefaultModel(settings, 'local')), postJson);
  }
}

function withDefaultModel(settings: AiSettings, provider: Exclude<ProviderId, 'none'>): AiSettings {
  return { ...settings, model: settings.model.trim() || DEFAULT_MODELS[provider] };
}

function withDefaultBaseUrl(settings: AiSettings): AiSettings {
  return { ...settings, baseUrl: settings.baseUrl.trim() || DEFAULT_LOCAL_BASE_URL };
}
