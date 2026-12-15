import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createAnthropicProvider } from '../../src/ai/anthropic.ts';
import { AiError } from '../../src/ai/provider.ts';
import {
  failingWith,
  onlyPost,
  replyingWith,
  SAMPLE_REQUEST,
  settingsFor,
  TEST_KEY,
} from './fakes.ts';

const TEXT_REPLY = {
  type: 'message',
  content: [{ type: 'text', text: 'Hello.' }],
  stop_reason: 'end_turn',
};

function complete(reply: unknown): Promise<string> {
  const { postJson } = replyingWith(reply);
  return createAnthropicProvider(settingsFor('anthropic'), postJson).complete(SAMPLE_REQUEST);
}

describe('Anthropic provider: request', () => {
  it('posts to the Messages API with the key and version in headers', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const provider = createAnthropicProvider(settingsFor('anthropic'), fake.postJson);

    await provider.complete(SAMPLE_REQUEST);

    const post = onlyPost(fake);
    assert.equal(post.url, 'https://api.anthropic.com/v1/messages');
    assert.deepEqual(post.headers, {
      'content-type': 'application/json',
      'x-api-key': TEST_KEY,
      'anthropic-version': '2026-10-21',
    });
  });

  it('sends the model, the limit, the system prompt and one user message', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const provider = createAnthropicProvider(settingsFor('anthropic'), fake.postJson);

    await provider.complete(SAMPLE_REQUEST);

    assert.deepEqual(onlyPost(fake).body, {
      model: 'test-model',
      max_tokens: 256,
      system: 'Be brief.',
      messages: [{ role: 'user', content: 'Say hello.' }],
    });
  });

  it('trims a key and model pasted with stray spaces', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const settings = settingsFor('anthropic', { apiKey: ` ${TEST_KEY}\n`, model: ' test-model ' });

    await createAnthropicProvider(settings, fake.postJson).complete(SAMPLE_REQUEST);

    const post = onlyPost(fake);
    assert.equal(post.headers['x-api-key'], TEST_KEY);
    assert.equal((post.body as { model: string }).model, 'test-model');
  });

  it('names itself', () => {
    const { postJson } = replyingWith(TEXT_REPLY);
    assert.equal(createAnthropicProvider(settingsFor('anthropic'), postJson).id, 'anthropic');
  });
});

describe('Anthropic provider: reply', () => {
  it('returns the text of the reply', async () => {
    assert.equal(await complete(TEXT_REPLY), 'Hello.');
  });

  it('joins text blocks and skips thinking blocks', async () => {
    const reply = {
      content: [
        { type: 'thinking', thinking: '', signature: 'abc' },
        { type: 'text', text: 'Hello' },
        { type: 'text', text: ', there.' },
      ],
      stop_reason: 'end_turn',
    };
    assert.equal(await complete(reply), 'Hello, there.');
  });
});

describe('Anthropic provider: errors', () => {
  it('asks for a key before sending anything', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const settings = settingsFor('anthropic', { apiKey: '  ' });
    const provider = createAnthropicProvider(settings, fake.postJson);

    await assert.rejects(provider.complete(SAMPLE_REQUEST), {
      name: 'AiError',
      message: 'Add your Anthropic API key in the Focus settings.',
    });
    assert.equal(fake.posts.length, 0);
  });

  it('asks for a model before sending anything', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const settings = settingsFor('anthropic', { model: '' });
    const provider = createAnthropicProvider(settings, fake.postJson);

    await assert.rejects(provider.complete(SAMPLE_REQUEST), {
      name: 'AiError',
      message: 'Choose a Claude model in the Focus settings.',
    });
    assert.equal(fake.posts.length, 0);
  });

  it('reports a failed request with its reason', async () => {
    const postJson = failingWith(new Error('Request failed, status 529'));
    const provider = createAnthropicProvider(settingsFor('anthropic'), postJson);

    await assert.rejects(provider.complete(SAMPLE_REQUEST), {
      name: 'AiError',
      message: 'The request to Anthropic failed: Request failed, status 529',
    });
  });

  it('reports a failed request that gave no reason', async () => {
    const provider = createAnthropicProvider(settingsFor('anthropic'), failingWith('offline'));

    await assert.rejects(provider.complete(SAMPLE_REQUEST), {
      name: 'AiError',
      message: 'The request to Anthropic failed.',
    });
  });

  it('never repeats the key from a failed request', async () => {
    const postJson = failingWith(new Error(`401 for x-api-key ${TEST_KEY}`));
    const provider = createAnthropicProvider(settingsFor('anthropic'), postJson);

    await assert.rejects(provider.complete(SAMPLE_REQUEST), (error: unknown) => {
      assert.ok(error instanceof AiError);
      assert.equal(
        error.message,
        'The request to Anthropic failed: 401 for x-api-key [key hidden]',
      );
      assert.equal(error.cause, undefined);
      return true;
    });
  });

  it("keeps Anthropic's own error message", async () => {
    const reply = {
      type: 'error',
      error: { type: 'not_found_error', message: 'model: test-model' },
    };
    await assert.rejects(complete(reply), {
      name: 'AiError',
      message: 'An error came back from Anthropic: model: test-model',
    });
  });

  it('never repeats the key from an error reply', async () => {
    const reply = { type: 'error', error: { message: `invalid x-api-key: ${TEST_KEY}` } };
    await assert.rejects(complete(reply), {
      name: 'AiError',
      message: 'An error came back from Anthropic: invalid x-api-key: [key hidden]',
    });
  });

  it('reports a refusal without reading the content', async () => {
    const reply = { content: [{ type: 'text', text: 'partial' }], stop_reason: 'refusal' };
    await assert.rejects(complete(reply), {
      name: 'AiError',
      message: 'The request was declined by Anthropic.',
    });
  });

  it('reports a reply that ran out of tokens while thinking', async () => {
    const reply = {
      content: [{ type: 'thinking', thinking: '', signature: 'abc' }],
      stop_reason: 'max_tokens',
    };
    await assert.rejects(complete(reply), {
      name: 'AiError',
      message:
        'The reply from Anthropic was cut off before any text arrived. ' +
        'Try again, or choose a different model.',
    });
  });

  it('reports a reply with no text', async () => {
    for (const reply of [{ content: [], stop_reason: 'end_turn' }, { content: 'oops' }, {}]) {
      await assert.rejects(complete(reply), {
        name: 'AiError',
        message: 'The reply from Anthropic was empty. Please try again.',
      });
    }
  });

  it('reports a reply that is not an object', async () => {
    for (const reply of [null, 'gateway timeout', [TEXT_REPLY]]) {
      await assert.rejects(complete(reply), {
        name: 'AiError',
        message: 'The reply from Anthropic could not be read.',
      });
    }
  });
});
