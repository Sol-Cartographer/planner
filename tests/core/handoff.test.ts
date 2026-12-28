import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  FOCUS_ACTION,
  FOCUS_ADDRESS,
  RINGS_ADDRESS,
  asksForDay,
  asksToCapture,
  handoffAddress,
  shortcutAddress,
  thoughtFromAddress,
} from '../../src/core/handoff.ts';

describe('the address of Focus', () => {
  it('is obsidian://focus', () => {
    assert.equal(FOCUS_ACTION, 'focus');
    assert.equal(FOCUS_ADDRESS, 'obsidian://focus');
  });
});

describe('shortcutAddress', () => {
  it('runs the named Shortcut with the seconds as text and comes back to Focus', () => {
    assert.equal(
      shortcutAddress('Timer', 300),
      'shortcuts://x-callback-url/run-shortcut?name=Timer&input=text&text=300&x-success=obsidian%3A%2F%2Ffocus',
    );
  });

  it('encodes a name with spaces and signs, so it arrives as it was typed', () => {
    const address = shortcutAddress('Focus timer & bell', 1500);
    assert.match(address, /\?name=Focus%20timer%20%26%20bell&input=text&text=1500&/);
    assert.equal(new URL(address).searchParams.get('name'), 'Focus timer & bell');
    assert.equal(new URL(address).searchParams.get('x-success'), FOCUS_ADDRESS);
  });
});

describe('RINGS_ADDRESS', () => {
  it('runs the shortcut “Focus rings”, hands it nothing, and comes back to Focus', () => {
    assert.equal(RINGS_ADDRESS, 'shortcuts://x-callback-url/run-shortcut?name=Focus%20rings&x-success=obsidian%3A%2F%2Ffocus');
  });
});

describe('handoffAddress', () => {
  it('is the Shortcut’s address on a phone or tablet when one is named', () => {
    assert.equal(handoffAddress('  Timer ', true, 300), shortcutAddress('Timer', 300));
  });

  it('is nothing when no Shortcut is named', () => {
    assert.equal(handoffAddress('', true, 300), null);
    assert.equal(handoffAddress('   ', true, 300), null);
  });

  it('is nothing on a computer, which rings by itself', () => {
    assert.equal(handoffAddress('Timer', false, 300), null);
  });
});

describe('thoughtFromAddress', () => {
  it('is the text of the capture parameter, trimmed', () => {
    assert.equal(thoughtFromAddress({ action: 'focus', capture: '  Call Sam ' }), 'Call Sam');
  });

  it('is nothing when the address only opens Focus', () => {
    assert.equal(thoughtFromAddress({ action: 'focus' }), null);
    assert.equal(thoughtFromAddress({ action: 'focus', capture: '  ' }), null);
  });

  it('is nothing when the parameter was written without a value', () => {
    assert.equal(thoughtFromAddress({ action: 'focus', capture: 'true' }), null);
  });
});

describe('asksForDay', () => {
  it('is true for the Day screen by its name, and for nothing else', () => {
    assert.equal(asksForDay({ action: 'focus', screen: 'day' }), true);
    for (const screen of [undefined, '', 'true', 'calm', 'Day']) assert.equal(asksForDay({ action: 'focus', screen }), false);
  });
});

describe('asksToCapture', () => {
  it('is true for the screen of that name, and not because a thought comes along', () => {
    assert.equal(asksToCapture({ screen: 'capture' }), true);
    for (const parameters of [{}, { screen: 'day' }, { capture: 'Call Sam' }]) assert.equal(asksToCapture(parameters), false);
  });
});
