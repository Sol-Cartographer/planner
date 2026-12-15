/**
 * The one seam between Focus and a language model.
 *
 * Focus is not tied to any account: the user picks a provider and supplies
 * their own key, or points at a model running on their own machine. Every
 * provider is reduced to "send a system prompt and a user message, get text
 * back", which is all the features in `assistant.ts` need.
 */

export type ProviderId = 'none' | 'anthropic' | 'openai' | 'gemini' | 'local';

export interface AiSettings {
  provider: ProviderId;
  /** The user's own key. Not used by `local` unless their server asks for one. */
  apiKey: string;
  /** Model name; empty means the provider's default from `DEFAULT_MODELS`. */
  model: string;
  /** Base URL of an OpenAI-compatible server, used by `local` (for example Ollama). */
  baseUrl: string;
}

export interface CompletionRequest {
  system: string;
  user: string;
  /** Upper bound on the reply length, in tokens. */
  maxTokens: number;
}

export interface AiProvider {
  readonly id: ProviderId;
  complete(request: CompletionRequest): Promise<string>;
}

/** A plain JSON POST. Obsidian supplies one that is not subject to CORS; tests supply a fake. */
export type PostJson = (
  url: string,
  headers: Record<string, string>,
  body: unknown,
) => Promise<unknown>;

/** Raised for anything that stops a completion: no key, a refused request, an unreadable reply. */
export class AiError extends Error {
  override name = 'AiError';
}
