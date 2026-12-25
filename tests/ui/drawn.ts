/** The real screens, drawn on a page that is only pretended, and what a person does there. */

import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

import { transformSync } from 'esbuild';
import { h, options, render } from 'preact';

import type { FocusSession } from '../../src/ui/session.ts';
import { TestElement, TestPage } from './page.ts';
import { settle } from './sessions.ts';

// Node does not read TSX by itself, and gives a JSON file only as a whole.
registerHooks({
  load: (url, context, next) => {
    const loader = (['tsx', 'json'] as const).find((ending) => url.endsWith(`.${ending}`));
    if (!loader) return next(url, context);
    const { code } = transformSync(readFileSync(new URL(url), 'utf8'), { loader, format: 'esm', jsx: 'automatic', jsxImportSource: 'preact' });
    return { format: 'module', source: code, shortCircuit: true };
  },
});

/** Nothing on this page has a size, so there is never another one to tell of. */
class ResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

// Preact makes its elements with the page of the main window, wherever they go.
Object.assign(globalThis, { document: new TestPage(), HTMLElement: TestElement, ResizeObserver });
// What waits for the next frame would wait for ever here.
options.requestAnimationFrame = queueMicrotask;

const { App } = await import('../../src/ui/App.tsx');

/** What a person can do with the screens that are drawn in this element. */
export function handsOn(within: TestElement) {
  const find = (what: string, isIt: (element: TestElement) => boolean): TestElement => {
    // What is behind a sheet cannot be reached.
    const found = (within.querySelector('.focus-sheet') ?? within).everything.find(isIt);
    if (!found) throw new Error(`There is no ${what} in “${within.textContent}”.`);
    return found;
  };
  /** A field by its id, or by what a screen reader calls it. */
  const field = (name: string) => find(name, ({ attributes }) => [attributes.get('id'), attributes.get('aria-label')].includes(name));
  const key = (words: string) =>
    find(words, ({ localName, attributes, textContent }) => localName === 'button' && [textContent, attributes.get('aria-label')].includes(words));

  return {
    field,
    type: async (name: string, text: string) => {
      const typedIn = field(name);
      typedIn.focus();
      typedIn.value = text;
      typedIn.dispatchEvent(new Event('input'));
      await settle();
    },
    press: async (words: string) => {
      const pressed = key(words);
      pressed.focus();
      pressed.dispatchEvent(new Event('click'));
      if (pressed.attributes.get('type') === 'submit') pressed.closest('form')?.dispatchEvent(new Event('submit'));
      await settle();
    },
  };
}

export async function drawFocus(session: FocusSession) {
  let page = new TestPage();
  const tab = new TestElement('div', page);
  /** Draws it on a page, which can be another one than before. */
  const drawOn = async (where: TestPage) => {
    page = where;
    page.body.insertBefore(tab, null);
    render(h(App, { session, hardStop: '17:30', page: page as unknown as Document }), tab as unknown as Element);
    await settle();
  };
  await drawOn(page);

  return {
    page: () => page,
    moveToOwnWindow: () => drawOn(new TestPage()),
    ...handsOn(tab),
    close: async () => {
      render(null, tab as unknown as Element);
      await settle();
    },
  };
}
