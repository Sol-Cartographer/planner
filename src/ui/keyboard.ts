import type { RefObject } from 'preact';
import { useLayoutEffect } from 'preact/hooks';

/** Where the keyboard finds a place: in the first of these that is on screen. */
const PLACES = [
  // The field a sheet has marked for it, or else the sheet itself.
  '.focus-sheet [data-keyboard]',
  '.focus-sheet__panel',
  // The switch says which screen this is. Three designs have none.
  '.focus-head [aria-pressed="true"]',
  '.focus__scroll',
];

/** The outermost element of every Focus there is. One can be in a window of its own, so each is asked for its page. */
const everyFocus = new Set<HTMLElement>();

/** Has the keyboard looked after in this Focus for as long as it is there. */
export function useKeptKeyboard(focus: RefObject<HTMLElement>): void {
  useLayoutEffect(() => {
    const element = focus.current;
    if (!element) return;
    everyFocus.add(element);
    return () => {
      everyFocus.delete(element);
    };
  }, []);
}

/**
 * Draws, and gives the keyboard a place in Focus again when what had it there is gone. Many a key goes away with its
 * own press, and the browser then leaves the keyboard nowhere: the next Tab would begin outside Focus.
 */
export function drawKeepingKeyboard(draw: () => void, focuses: Iterable<HTMLElement> = everyFocus): void {
  const withKeyboard = [...focuses].filter((focus) => focus.contains(focus.ownerDocument.activeElement));
  draw();
  for (const focus of withKeyboard) {
    const { activeElement, body } = focus.ownerDocument;
    if (activeElement === body) placeIn(focus)?.focus({ preventScroll: true });
  }
}

function placeIn(focus: HTMLElement): HTMLElement | null {
  for (const place of PLACES) {
    const found = focus.querySelector<HTMLElement>(place);
    if (found) return found;
  }
  return null;
}
