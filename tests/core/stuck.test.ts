import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { STUCK_LABELS, respondToStuck } from '../../src/core/stuck.ts';

describe('STUCK_LABELS', () => {
  it('has the sentence and the hint for each reason', () => {
    assert.deepEqual(STUCK_LABELS, {
      unclear: { label: 'Don’t know how to start', hint: 'Ask' },
      tooBig: { label: 'It’s too big', hint: 'Shrink' },
      scared: { label: 'I’m scared of it', hint: '2 min' },
      noEnergy: { label: 'No energy today', hint: 'Rest' },
    });
  });
});

describe('respondToStuck', () => {
  it('asks for one question when the start is unclear', () => {
    assert.deepEqual(respondToStuck('unclear'), {
      step: 'Write the one question you would need answered. That is the whole step.',
      seconds: 300,
      flagDread: false,
      energy: null,
    });
  });

  it('asks only to name the first part when the task is too big', () => {
    assert.deepEqual(respondToStuck('tooBig'), {
      step: 'Open it and name the first part out loud. Nothing more.',
      seconds: 300,
      flagDread: false,
      energy: null,
    });
  });

  it('asks for two minutes of looking and marks the task as dreaded when the user is scared', () => {
    assert.deepEqual(respondToStuck('scared'), {
      step: 'Two minutes. Only look at it. Finishing is not allowed.',
      seconds: 120,
      flagDread: true,
      energy: null,
    });
  });

  it('asks for one small touch and lowers the day when there is no energy', () => {
    assert.deepEqual(respondToStuck('noEnergy'), {
      step: 'One small touch, then rest on purpose. The rest is held for you.',
      seconds: 120,
      flagDread: false,
      energy: 'low',
    });
  });

  it('hands out a fresh reply each time, so changing one cannot change the next', () => {
    const reply = respondToStuck('scared');
    reply.step = 'changed';
    assert.notEqual(respondToStuck('scared').step, 'changed');
  });
});
