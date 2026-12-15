import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createGeminiProvider } from '../../src/ai/gemini.ts';
import {
  failingWith,
  onlyPost,
  replyingWith,
  SAMPLE_REQUEST,
  settingsFor,
  TEST_KEY,
} from './fakes.ts';

const TEXT_REPLY = {
  candidates: [
    { content: { role: 'model', parts: [{ text: 'Hello.' }] }, finishReason: 'STOP', index: 0 },
  ],
};

function replyWith(parts: unknown[], finishReason: string): unknown {
  return { candidates: [{ content: { role: 'model', parts }, finishReason, index: 0 }] };
}

function complete(reply: unknown): Promise<string> {
  const { postJson } = replyingWith(reply);
  return createGeminiProvider(settingsFor('gemini'), postJson).complete(SAMPLE_REQUEST);
}

describe('Gemini provider: request', () => {
  it('posts to generateContent for the chosen model', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const settings = settingsFor('gemini', { model: 'gemini-test-flash' });

    await createGeminiProvider(settings, fake.postJson).complete(SAMPLE_REQUEST);

    assert.equal(
      onlyPost(fake).url,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-test-flash:generateContent',
    );
  });

  it('sends the key in a header and never in the URL', async () => {
    const fake = replyingWith(TEXT_REPLY);

    await createGeminiProvider(settingsFor('gemini'), fake.postJson).complete(SAMPLE_REQUEST);

    const post = onlyPost(fake);
    assert.deepEqual(post.headers, {
      'content-type': 'application/json',
      'x-goog-api-key': TEST_KEY,
    });
    assert.ok(!post.url.includes(TEST_KEY));
    assert.ok(!post.url.includes('?'));
  });

  it('sends the system instruction, one user turn and the token limit', async () => {
    const fake = replyingWith(TEXT_REPLY);

    await createGeminiProvider(settingsFor('gemini'), fake.postJson).complete(SAMPLE_REQUEST);

    assert.deepEqual(onlyPost(fake).body, {
      systemInstruction: { parts: [{ text: 'Be brief.' }] },
      contents: [{ role: 'user', parts: [{ text: 'Say hello.' }] }],
      generationConfig: { maxOutputTokens: 256 },
    });
  });

  it('keeps a model name from changing the path of the URL', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const settings = settingsFor('gemini', { model: 'odd/name?x=1' });

    await createGeminiProvider(settings, fake.postJson).complete(SAMPLE_REQUEST);

    assert.equal(
      onlyPost(fake).url,
      'https://generativelanguage.googleapis.com/v1beta/models/odd%2Fname%3Fx%3D1:generateContent',
    );
  });

  it('names itself', () => {
    const { postJson } = replyingWith(TEXT_REPLY);
    assert.equal(createGeminiProvider(settingsFor('gemini'), postJson).id, 'gemini');
  });
});

describe('Gemini provider: reply', () => {
  it('returns the text of the first candidate', async () => {
    assert.equal(await complete(TEXT_REPLY), 'Hello.');
  });

  it('joins the answer parts and leaves out thoughts', async () => {
    const parts = [
      { text: 'They want a greeting.', thought: true },
      { text: 'Hello' },
      { text: ', there.' },
    ];
    assert.equal(await complete(replyWith(parts, 'STOP')), 'Hello, there.');
  });
});

describe('Gemini provider: errors', () => {
  it('asks for a key before sending anything', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const provider = createGeminiProvider(settingsFor('gemini', { apiKey: '' }), fake.postJson);

    await assert.rejects(provider.complete(SAMPLE_REQUEST), {
      name: 'AiError',
      message: 'Add your Gemini API key in the Focus settings.',
    });
    assert.equal(fake.posts.length, 0);
  });

  it('asks for a model before sending anything', async () => {
    const fake = replyingWith(TEXT_REPLY);
    const provider = createGeminiProvider(settingsFor('gemini', { model: '' }), fake.postJson);

    await assert.rejects(provider.complete(SAMPLE_REQUEST), {
      name: 'AiError',
      message: 'Choose a Gemini model in the Focus settings.',
    });
    assert.equal(fake.posts.length, 0);
  });

  it('reports a failed request without repeating the key', async () => {
    const postJson = failingWith(new Error(`status 403 with x-goog-api-key ${TEST_KEY}`));
    const provider = createGeminiProvider(settingsFor('gemini'), postJson);

    await assert.rejects(provider.complete(SAMPLE_REQUEST), {
      name: 'AiError',
      message: 'The request to Gemini failed: status 403 with x-goog-api-key [key hidden]',
    });
  });

  it("keeps Gemini's own error message, without the key", async () => {
    const reply = {
      error: { code: 400, message: `API key not valid: ${TEST_KEY}`, status: 'INVALID_ARGUMENT' },
    };
    await assert.rejects(complete(reply), {
      name: 'AiError',
      message: 'An error came back from Gemini: API key not valid: [key hidden]',
    });
  });

  it('reports a blocked prompt', async () => {
    await assert.rejects(complete({ promptFeedback: { blockReason: 'SAFETY' } }), {
      name: 'AiError',
      message: 'The request was declined by Gemini.',
    });
  });

  it('reports a reply stopped by a filter', async () => {
    for (const finishReason of ['SAFETY', 'RECITATION', 'PROHIBITED_CONTENT']) {
      await assert.rejects(complete(replyWith([], finishReason)), {
        name: 'AiError',
        message: 'The request was declined by Gemini.',
      });
    }
  });

  it('reports a reply that ran out of tokens while thinking', async () => {
    const reply = replyWith([{ text: 'Still working it out', thought: true }], 'MAX_TOKENS');
    await assert.rejects(complete(reply), {
      name: 'AiError',
      message:
        'The reply from Gemini was cut off before any text arrived. ' +
        'Try again, or choose a different model.',
    });
  });

  it('reports a reply with no text', async () => {
    const replies = [
      replyWith([], 'STOP'),
      { candidates: [{ finishReason: 'STOP' }] },
      { candidates: [] },
      {},
    ];
    for (const reply of replies) {
      await assert.rejects(complete(reply), {
        name: 'AiError',
        message: 'The reply from Gemini was empty. Please try again.',
      });
    }
  });

  it('reports a reply that is not an object', async () => {
    await assert.rejects(complete(undefined), {
      name: 'AiError',
      message: 'The reply from Gemini could not be read.',
    });
  });
});
