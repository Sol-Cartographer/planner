import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createLocalProvider, createOpenAiProvider } from '../../src/ai/openai.ts';
import {
  failingWith,
  onlyPost,
  replyingWith,
  SAMPLE_REQUEST,
  settingsFor,
  TEST_KEY,
} from './fakes.ts';

const OLLAMA_URL = 'http://localhost:11434/v1';

const TEXT_REPLY = {
  object: 'chat.completion',
  choices: [
    {
      index: 0,
      message: { role: 'assistant', content: 'Hello.', refusal: null },
      finish_reason: 'stop',
    },
  ],
};

function replyWith(message: unknown, finishReason: string): unknown {
  return { choices: [{ index: 0, message, finish_reason: finishReason }] };
}

function completeOpenAi(reply: unknown): Promise<string> {
  const { postJson } = replyingWith(reply);
  return createOpenAiProvider(settingsFor('openai'), postJson).complete(SAMPLE_REQUEST);
}

function completeLocal(reply: unknown): Promise<string> {
  const { postJson } = replyingWith(reply);
  const settings = settingsFor('local', { baseUrl: OLLAMA_URL });
  return createLocalProvider(settings, postJson).complete(SAMPLE_REQUEST);
}

describe('OpenAI provider: request', () => {
  it('posts to Chat Completions with the key as a bearer token', async () => {
    const fake = replyingWith(TEXT_REPLY);

    await createOpenAiProvider(settingsFor('openai'), fake.postJson).complete(SAMPLE_REQUEST);

    const post = onlyPost(fake);
    assert.equal(post.url, 'https://api.openai.com/v1/chat/completions');
    assert.deepEqual(post.headers, {
      'content-type': 'application/json',
      authorization: `Bearer ${TEST_KEY}`,
    });
  });

  it('sends a developer message, a user message and max_completion_tokens', async () => {
    const fake = replyingWith(TEXT_REPLY);

    await createOpenAiProvider(settingsFor('openai'), fake.postJson).complete(SAMPLE_REQUEST);

    assert.deepEqual(onlyPost(fake).body, {
      model: 'test-model',
      messages: [
        { role: 'developer', content: 'Be brief.' },
        { role: 'user', content: 'Say hello.' },
      ],
      max_completion_tokens: 256,
    });
  });

  it('ignores a base URL meant for the local provider', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const settings = settingsFor('openai', { baseUrl: OLLAMA_URL });

    await createOpenAiProvider(settings, fake.postJson).complete(SAMPLE_REQUEST);

    assert.equal(onlyPost(fake).url, 'https://api.openai.com/v1/chat/completions');
  });

  it('names itself', () => {
    const { postJson } = replyingWith(TEXT_REPLY);
    assert.equal(createOpenAiProvider(settingsFor('openai'), postJson).id, 'openai');
  });
});

describe('OpenAI provider: reply', () => {
  it('returns the text of the first choice', async () => {
    assert.equal(await completeOpenAi(TEXT_REPLY), 'Hello.');
  });

  it('trims space around the text', async () => {
    const reply = replyWith({ role: 'assistant', content: '\n Hello. \n' }, 'stop');
    assert.equal(await completeOpenAi(reply), 'Hello.');
  });
});

describe('OpenAI provider: errors', () => {
  it('asks for a key before sending anything', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const provider = createOpenAiProvider(settingsFor('openai', { apiKey: '' }), fake.postJson);

    await assert.rejects(provider.complete(SAMPLE_REQUEST), {
      name: 'AiError',
      message: 'Add your OpenAI API key in the Focus settings.',
    });
    assert.equal(fake.posts.length, 0);
  });

  it('asks for a model before sending anything', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const provider = createOpenAiProvider(settingsFor('openai', { model: ' ' }), fake.postJson);

    await assert.rejects(provider.complete(SAMPLE_REQUEST), {
      name: 'AiError',
      message: 'Choose an OpenAI model in the Focus settings.',
    });
    assert.equal(fake.posts.length, 0);
  });

  it('reports a failed request without repeating the key', async () => {
    const postJson = failingWith(new Error(`status 401, sent Bearer ${TEST_KEY}`));
    const provider = createOpenAiProvider(settingsFor('openai'), postJson);

    await assert.rejects(provider.complete(SAMPLE_REQUEST), {
      name: 'AiError',
      message: 'The request to OpenAI failed: status 401, sent Bearer [key hidden]',
    });
  });

  it("keeps OpenAI's own error message, without the key", async () => {
    const reply = {
      error: {
        message: `Incorrect API key provided: ${TEST_KEY}.`,
        type: 'invalid_request_error',
        code: 'invalid_api_key',
      },
    };
    await assert.rejects(completeOpenAi(reply), {
      name: 'AiError',
      message: 'An error came back from OpenAI: Incorrect API key provided: [key hidden].',
    });
  });

  it('shortens a very long error message to one line', async () => {
    const reply = { error: { message: `Line one.\n${'x'.repeat(400)}` } };
    await assert.rejects(completeOpenAi(reply), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.ok(error.message.startsWith('An error came back from OpenAI: Line one. xxx'));
      assert.ok(error.message.endsWith('x…'));
      assert.ok(error.message.length < 340);
      return true;
    });
  });

  it('reports an error reply that has no message', async () => {
    await assert.rejects(completeOpenAi({ error: { code: 'server_error' } }), {
      name: 'AiError',
      message: 'An error came back from OpenAI.',
    });
  });

  it('reports a refusal', async () => {
    const message = { role: 'assistant', content: null, refusal: 'I cannot help.' };
    const reply = replyWith(message, 'stop');
    await assert.rejects(completeOpenAi(reply), {
      name: 'AiError',
      message: 'The request was declined by OpenAI.',
    });
  });

  it('reports a reply stopped by the content filter', async () => {
    const reply = replyWith({ role: 'assistant', content: null }, 'content_filter');
    await assert.rejects(completeOpenAi(reply), {
      name: 'AiError',
      message: 'The request was declined by OpenAI.',
    });
  });

  it('reports a reply that ran out of tokens while reasoning', async () => {
    const reply = replyWith({ role: 'assistant', content: '' }, 'length');
    await assert.rejects(completeOpenAi(reply), {
      name: 'AiError',
      message:
        'The reply from OpenAI was cut off before any text arrived. ' +
        'Try again, or choose a different model.',
    });
  });

  it('reports a reply with no text', async () => {
    const replies = [replyWith({ role: 'assistant', content: null }, 'stop'), { choices: [] }, {}];
    for (const reply of replies) {
      await assert.rejects(completeOpenAi(reply), {
        name: 'AiError',
        message: 'The reply from OpenAI was empty. Please try again.',
      });
    }
  });

  it('reports a reply that is not an object', async () => {
    await assert.rejects(completeOpenAi('<html>Bad gateway</html>'), {
      name: 'AiError',
      message: 'The reply from OpenAI could not be read.',
    });
  });
});

describe('local provider: request', () => {
  it('posts to the server at the base URL, with no key when none is set', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const settings = settingsFor('local', { apiKey: '', baseUrl: OLLAMA_URL });

    await createLocalProvider(settings, fake.postJson).complete(SAMPLE_REQUEST);

    const post = onlyPost(fake);
    assert.equal(post.url, 'http://localhost:11434/v1/chat/completions');
    assert.deepEqual(post.headers, { 'content-type': 'application/json' });
  });

  it('sends a system message, a user message and max_tokens', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const settings = settingsFor('local', { baseUrl: OLLAMA_URL, model: 'llama3.2' });

    await createLocalProvider(settings, fake.postJson).complete(SAMPLE_REQUEST);

    assert.deepEqual(onlyPost(fake).body, {
      model: 'llama3.2',
      messages: [
        { role: 'system', content: 'Be brief.' },
        { role: 'user', content: 'Say hello.' },
      ],
      max_tokens: 256,
    });
  });

  it('sends the key when the server asks for one', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const settings = settingsFor('local', { baseUrl: OLLAMA_URL });

    await createLocalProvider(settings, fake.postJson).complete(SAMPLE_REQUEST);

    assert.equal(onlyPost(fake).headers.authorization, `Bearer ${TEST_KEY}`);
  });

  it('accepts a base URL with trailing slashes or spaces', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const settings = settingsFor('local', { baseUrl: ' http://localhost:1234/v1// ' });

    await createLocalProvider(settings, fake.postJson).complete(SAMPLE_REQUEST);

    assert.equal(onlyPost(fake).url, 'http://localhost:1234/v1/chat/completions');
  });

  it('names itself', () => {
    const { postJson } = replyingWith(TEXT_REPLY);
    assert.equal(createLocalProvider(settingsFor('local'), postJson).id, 'local');
  });
});

describe('local provider: reply and errors', () => {
  it('returns the text of the first choice', async () => {
    assert.equal(await completeLocal(TEXT_REPLY), 'Hello.');
  });

  it('asks for the server address before sending anything', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const provider = createLocalProvider(settingsFor('local', { baseUrl: '' }), fake.postJson);

    await assert.rejects(provider.complete(SAMPLE_REQUEST), {
      name: 'AiError',
      message: 'Add the address of your local model server in the Focus settings.',
    });
    assert.equal(fake.posts.length, 0);
  });

  it('asks for a model before sending anything', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const settings = settingsFor('local', { baseUrl: OLLAMA_URL, model: '' });

    await assert.rejects(createLocalProvider(settings, fake.postJson).complete(SAMPLE_REQUEST), {
      name: 'AiError',
      message: 'Choose which local model to use in the Focus settings.',
    });
    assert.equal(fake.posts.length, 0);
  });

  it('reports a server that is not running', async () => {
    const settings = settingsFor('local', { baseUrl: OLLAMA_URL });
    const postJson = failingWith(new Error('net::ERR_CONNECTION_REFUSED'));
    const provider = createLocalProvider(settings, postJson);

    await assert.rejects(provider.complete(SAMPLE_REQUEST), {
      name: 'AiError',
      message: 'The request to your local model failed: net::ERR_CONNECTION_REFUSED',
    });
  });

  it('keeps an error sent as an object', async () => {
    const reply = { error: { message: 'model "llama9" not found', type: 'not_found_error' } };
    await assert.rejects(completeLocal(reply), {
      name: 'AiError',
      message: 'An error came back from your local model: model "llama9" not found',
    });
  });

  it('keeps an error sent as plain text', async () => {
    await assert.rejects(completeLocal({ error: 'model is still loading' }), {
      name: 'AiError',
      message: 'An error came back from your local model: model is still loading',
    });
  });

  it('reports a reply with no text', async () => {
    await assert.rejects(completeLocal(replyWith({ role: 'assistant', content: '  ' }, 'stop')), {
      name: 'AiError',
      message: 'The reply from your local model was empty. Please try again.',
    });
  });
});
