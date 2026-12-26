import { useRef } from 'preact/hooks';

import { takesPress } from './calm/keys.ts';

/**
 * For what moves by itself, perhaps under a finger. In the first second after a `move`, `onClickCapture` holds back every tap,
 * because it was meant for what lay there before. A press by the keyboard goes with its key, and has no `detail`.
 */
export function useMoving() {
  const moved = useRef({ since: -Infinity });
  return {
    move: (scroller: HTMLElement, act: () => void) => {
      const before = scroller.scrollTop;
      act();
      if (scroller.scrollTop !== before) moved.current = { since: performance.now() };
    },
    onClickCapture: (event: MouseEvent) => {
      if (event.detail === 0 || takesPress(moved.current, performance.now())) return;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}

/**
 * Brings a whole part of what scrolls into view, clear of what lies over its edges, which its `scroll-padding` says. A part
 * that is too tall is seen from its beginning. The browser's own way would move the pane around the sheet as well.
 */
export function scrollTo(scroller: HTMLElement, { offsetTop, offsetHeight }: HTMLElement): void {
  const { scrollPaddingTop, scrollPaddingBottom } = getComputedStyle(scroller);
  // Where nothing lies over an edge it says `auto`.
  const covered = (padding: string) => Number.parseFloat(padding) || 0;
  const highest = offsetTop - covered(scrollPaddingTop);
  const lowest = offsetTop + offsetHeight + covered(scrollPaddingBottom) - scroller.clientHeight;
  scroller.scrollTop = Math.min(highest, Math.max(lowest, scroller.scrollTop));
}
