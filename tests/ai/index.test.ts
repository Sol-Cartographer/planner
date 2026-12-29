import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createProvider, DEFAULT_LOCAL_BASE_URL, DEFAULT_MODELS } from '../../src/ai/index.ts';
import type { AiProvider, ProviderId } from '../../src/ai/provider.ts';
import { onlyPost, replyingWith, SAMPLE_REQUEST, settingsFor } from './fakes.ts';
import type { FakePostJson } from './fakes.ts';

const REPLIES: Record<Exclude<ProviderId, 'none'>, unknown> = {
  anthropic: { content: [{ type: 'text', text: 'Hello.' }], stop_reason: 'end_turn' },
  openai: { choices: [{ message: { content: 'Hello.' }, finish_reason: 'stop' }] },
  gemini: { candidates: [{ content: { parts: [{ text: 'Hello.' }] }, finishReason: 'STOP' }] },
  local: { choices: [{ message: { content: 'Hello.' }, finish_reason: 'stop' }] },
};

function mustExist(provider: AiProvider | null): AiProvider {
  assert.ok(provider !== null);
  return provider;
}

function sentModel(fake: FakePostJson): unknown {
  return (onlyPost(fake).body as { model?: unknown }).model;
}

describe('createProvider', () => {
  it('returns null when the user has chosen no provider', () => {
    const { postJson } = replyingWith({});
    assert.equal(createProvider(settingsFor('none'), postJson), null);
  });

  it('creates the provider that was asked for', async () => {
    for (const id of ['anthropic', 'openai', 'gemini', 'local'] as const) {
      const { postJson } = replyingWith(REPLIES[id]);
      const provider = mustExist(createProvider(settingsFor(id), postJson));

      assert.equal(provider.id, id);
      assert.equal(await provider.complete(SAMPLE_REQUEST), 'Hello.');
    }
  });

  it('waits twenty seconds for an answer and no longer, whichever provider was asked', async ({ mock }) => {
    mock.timers.enable({ apis: ['setTimeout'] });
    for (const id of ['anthropic', 'openai', 'gemini', 'local'] as const) {
      const provider = mustExist(createProvider(settingsFor(id), () => new Promise(() => undefined)));
      let error: unknown = null;
      const asked = provider.complete(SAMPLE_REQUEST).catch((reason) => (error = reason));
      mock.timers.tick(19_999);
      await Promise.resolve();
      assert.equal(error, null);
      mock.timers.tick(1);
      await asked;
      assert.match(String(error), /AiError: The request to .+ failed: there was no answer in time/);
    }
  });

  it('waits longer when the request says so, whichever provider was asked', async ({ mock }) => {
    mock.timers.enable({ apis: ['setTimeout'] });
    for (const id of ['anthropic', 'openai', 'gemini', 'local'] as const) {
      const slow = () => new Promise((resolve) => setTimeout(() => resolve(REPLIES[id]), 59_999));
      const provider = mustExist(createProvider(settingsFor(id), slow));
      const asked = provider.complete({ ...SAMPLE_REQUEST, longestWaitMs: 60_000 });
      mock.timers.tick(59_999);
      assert.equal(await asked, 'Hello.');
    }
  });

  it('uses the default model when none is named', async () => {
    for (const id of ['anthropic', 'openai'] as const) {
      const fake = replyingWith(REPLIES[id]);
      const provider = mustExist(createProvider(settingsFor(id, { model: '  ' }), fake.postJson));

      await provider.complete(SAMPLE_REQUEST);

      assert.equal(sentModel(fake), DEFAULT_MODELS[id]);
    }
  });

  it('puts the default Gemini model in the address', async () => {
    const fake = replyingWith(REPLIES.gemini);
    const provider = mustExist(createProvider(settingsFor('gemini', { model: '' }), fake.postJson));

    await provider.complete(SAMPLE_REQUEST);

    assert.ok(onlyPost(fake).url.endsWith(`/models/${DEFAULT_MODELS.gemini}:generateContent`));
  });

  it('keeps a model the user named', async () => {
    const fake = replyingWith(REPLIES.anthropic);
    const settings = settingsFor('anthropic', { model: 'my-own-model' });

    await mustExist(createProvider(settings, fake.postJson)).complete(SAMPLE_REQUEST);

    assert.equal(sentModel(fake), 'my-own-model');
  });

  it('points the local provider at Ollama when no address is set', async () => {
    const fake = replyingWith(REPLIES.local);
    const settings = settingsFor('local', { apiKey: '', baseUrl: '' });

    await mustExist(createProvider(settings, fake.postJson)).complete(SAMPLE_REQUEST);

    assert.equal(onlyPost(fake).url, `${DEFAULT_LOCAL_BASE_URL}/chat/completions`);
  });

  it('keeps a local address the user set', async () => {
    const fake = replyingWith(REPLIES.local);
    const settings = settingsFor('local', { baseUrl: 'http://localhost:1234/v1' });

    await mustExist(createProvider(settings, fake.postJson)).complete(SAMPLE_REQUEST);

    assert.equal(onlyPost(fake).url, 'http://localhost:1234/v1/chat/completions');
  });

  it('asks the user to choose a local model, which has no default', async () => {
    const fake = replyingWith(REPLIES.local);
    const provider = mustExist(createProvider(settingsFor('local', { model: '' }), fake.postJson));

    await assert.rejects(provider.complete(SAMPLE_REQUEST), {
      name: 'AiError',
      message: 'Choose which local model to use in the Focus settings.',
    });
    assert.equal(fake.posts.length, 0);
  });
});

describe('defaults', () => {
  it('names a default model for each hosted provider and none for local', () => {
    assert.deepEqual(DEFAULT_MODELS, {
      anthropic: 'claude-haiku-5-5',
      openai: 'gpt-6-luna',
      gemini: 'gemini-3.5-flash-lite',
      local: '',
    });
  });

  it('points at Ollama on this machine', () => {
    assert.equal(DEFAULT_LOCAL_BASE_URL, 'http://localhost:11434/v1');
  });
});
