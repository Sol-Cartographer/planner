/**
 * Stand-ins for the network and for a provider, so no test makes a real call.
 */

import type {
  AiProvider,
  AiSettings,
  CompletionRequest,
  PostJson,
  ProviderId,
} from '../../src/ai/provider.ts';

/** A key that is easy to spot if it ever leaks into a URL or an error message. */
export const TEST_KEY = 'test-key-1234567890';

/** The request used wherever a test does not care about its content. */
export const SAMPLE_REQUEST: CompletionRequest = {
  system: 'Be brief.',
  user: 'Say hello.',
  maxTokens: 256,
};

export interface RecordedPost {
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

export interface FakePostJson {
  postJson: PostJson;
  /** Every request made so far, oldest first. */
  posts: RecordedPost[];
}

/** Settings for one provider with a key and a model filled in, plus any overrides. */
export function settingsFor(provider: ProviderId, overrides: Partial<AiSettings> = {}): AiSettings {
  return { provider, apiKey: TEST_KEY, model: 'test-model', baseUrl: '', ...overrides };
}

/** A `PostJson` that records each request and answers with `reply`. */
export function replyingWith(reply: unknown): FakePostJson {
  const posts: RecordedPost[] = [];
  const postJson: PostJson = async (url, headers, body) => {
    posts.push({ url, headers, body });
    return reply;
  };
  return { postJson, posts };
}

/** A `PostJson` whose request fails with `error`. */
export function failingWith(error: unknown): PostJson {
  return async () => {
    throw error;
  };
}

/** The single request a fake recorded; fails the test when there was not exactly one. */
export function onlyPost(fake: FakePostJson): RecordedPost {
  const [post, ...others] = fake.posts;
  if (post === undefined || others.length > 0) {
    throw new Error(`Expected exactly one request, saw ${fake.posts.length}.`);
  }
  return post;
}

export interface FakeProvider {
  provider: AiProvider;
  /** Every completion asked for so far, oldest first. */
  requests: CompletionRequest[];
}

/** A provider that records each completion request and answers with `reply`. */
export function providerReplying(reply: string): FakeProvider {
  const requests: CompletionRequest[] = [];
  const provider: AiProvider = {
    id: 'local',
    async complete(request) {
      requests.push(request);
      return reply;
    },
  };
  return { provider, requests };
}
