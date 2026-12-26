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
