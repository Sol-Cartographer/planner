import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const stylesheet = readFileSync(new URL('../../src/styles/undo.css', import.meta.url), 'utf8');

/** The lengths in a declared value, in pixels, once its variables are filled in. `room` is what Obsidian sets, if it is there. */
function lengths(value = '', room: string | null): number[] {
  const filledIn = value.replace(/var\((--[\w-]+)(?:, (\w+))?\)/, (_, name: string, otherwise: string) =>
    name === '--status-bar-scroll-padding' ? (room ?? otherwise) : (new RegExp(`${name}: (.*);`).exec(stylesheet)?.[1] ?? ''),
  );
  return filledIn === value ? [...value.matchAll(/\d+/g)].map(Number) : lengths(filledIn, room);
}

/** How tall the line with Undo is, and how much of that lies under its words. */
function look(room: string | null) {
  const height = lengths('var(--undo-strip)', room).reduce((sum, length) => sum + length, 0);
  const [, padding] = /\.focus-undo:not\(:empty\) \{[^}]*padding: ([^;]*);/.exec(stylesheet) ?? [];
  return { height, underWords: lengths(padding, room)[2] ?? 0 };
}

describe('the line with Undo', () => {
  it('has its words above the status bar that Obsidian lays over the foot of the window', () => {
    assert.deepEqual(look('30px'), { height: 82, underWords: 30 });
  });

  it('is as it was where there is no status bar', () => {
    assert.deepEqual([look(null), look('0')], [{ height: 52, underWords: 0 }, { height: 52, underWords: 0 }]);
    assert.match(stylesheet, /@property --focus-status-bar \{\s*syntax: '<length>';/);
  });
});
