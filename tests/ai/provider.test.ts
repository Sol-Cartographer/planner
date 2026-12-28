import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { chosenAi } from '../../src/ai/provider.ts';

const OPENAI = { apiKey: 'key-of-openai', model: 'my-model', baseUrl: '' };
const LOCAL = { apiKey: '', model: 'my-other-model', baseUrl: 'http://localhost:1234/v1' };
const NOTHING = { apiKey: '', model: '', baseUrl: '' };

describe('chosenAi', () => {
  const own = { openai: OPENAI, local: LOCAL };
  const picked = [
    ['openai', OPENAI],
    ['local', LOCAL],
    ['anthropic', NOTHING],
    ['none', NOTHING],
  ] as const;
  for (const [provider, typed] of picked) {
    it(`gives what was typed for the provider that is chosen, and nothing of another: ${provider}`, () => {
      assert.deepEqual(chosenAi({ provider, own }), { provider, ...typed });
    });
  }
});
