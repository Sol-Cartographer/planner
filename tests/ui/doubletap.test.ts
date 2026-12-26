import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { h, render } from 'preact';
import { useRef } from 'preact/hooks';

import { useDoubleTapGuard } from '../../src/ui/doubletap.ts';
import { click } from './drawn.ts';
import { TestElement, TestPage } from './page.ts';

/** A guard over some words, two keys of which one has an icon, a box in its label, and what lies beside a sheet. */
function guarded() {
  const pressed: string[] = [];
  const press = (name: string) => ({ id: name, onClick: () => void pressed.push(name) });
  const Guarded = () => {
    const root = useRef<HTMLDivElement>(null);
    useDoubleTapGuard(root);
    return h('div', { ref: root }, [
      h('p', { id: 'words' }),
      h('button', press('key'), h('svg', { id: 'icon' })),
      h('button', press('other key')),
      h('label', { id: 'label' }, h('input', press('box'))),
      h('div', { class: 'focus-sheet__backdrop', ...press('beside the sheet') }),
    ]);
  };
  const tab = new TestElement('div', new TestPage());
  render(h(Guarded, {}), tab as unknown as Element);
  const find = (id: string) => tab.everything.find(({ attributes }) => attributes.get('id') === id)!;
  return { pressed, find };
}

/** A tap so many milliseconds after the beginning and so many pixels from the left, or without a time a press by the keyboard. */
type Tap = [id: string, at?: number, x?: number];

describe('a second tap', () => {
  const cases: [string, Tap[], string[]][] = [
    ['does nothing on another thing that lies there by now', [['key', 0], ['other key', 150]], ['key']],
    ['does nothing beside a sheet that has just come up', [['key', 0], ['beside the sheet', 150]], ['key']],
    ['does nothing on what was behind a sheet', [['beside the sheet', 0], ['key', 150]], ['beside the sheet']],
    ['does nothing when a third one follows', [['key', 0], ['other key', 150], ['other key', 300]], ['key']],
    ['counts on the same thing', [['key', 0], ['key', 150]], ['key', 'key']],
    ['counts on a key whose icon was tapped first', [['icon', 0], ['key', 150]], ['key']],
    ['counts on a box and on its label, whose click comes on the box as well', [['label', 0], ['box', 0], ['label', 150], ['box', 150]], ['box', 'box']],
    ['counts in another place', [['key', 0], ['other key', 150, 24]], ['key', 'other key']],
    ['counts half a second later', [['key', 0], ['other key', 500]], ['key', 'other key']],
    ['counts after one beside a key', [['words', 0], ['key', 150]], ['key']],
    ['counts when it comes from the keyboard', [['key', 0], ['other key']], ['key', 'other key']],
  ];
  for (const [what, taps, counted] of cases) {
    it(what, () => {
      const { pressed, find } = guarded();
      for (const [id, at, x] of taps) click(find(id), at === undefined ? undefined : { at, x });
      assert.deepEqual(pressed, counted);
    });
  }

  it('does nothing on another thing that came while the finger was down', () => {
    const { pressed, find } = guarded();
    click(find('key'), { at: 0 });
    click(find('other key'), { at: 150, downOn: find('key') });
    assert.deepEqual(pressed, ['key']);
  });
});
