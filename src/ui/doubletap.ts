/**
 * Keeps the second half of a double tap from what the first did not press. A press often has something else come to lie
 * under the finger: another card, a sheet, or what was behind one.
 */

import type { RefObject } from 'preact';
import { useLayoutEffect } from 'preact/hooks';

/** The longest time between the two halves, and how far apart they can be on the screen. */
const DOUBLE_TAP_MS = 500;
const DOUBLE_TAP_PX = 24;

/** What a press can be on. The backdrop is what lies beside a sheet, and a press there closes it. */
const THINGS = 'button, input, textarea, summary, .focus-sheet__backdrop';

interface Press {
  thing: Element;
  /** Its name and the words of its row, because the next task on a list can be drawn on the very same element. */
  about: string;
  x: number;
  y: number;
  time: number;
}

/** Null for a press on nothing. An icon belongs to its key, and a label to its box, where the click comes a second time. */
function pressOf({ target, clientX, clientY, timeStamp }: MouseEvent): Press | null {
  const element = target as Element;
  const thing = element.closest('label')?.control ?? element.closest(THINGS);
  if (!thing) return null;
  const about = `${thing.getAttribute('aria-label')} ${thing.closest('li')?.textContent}`;
  return { thing, about, x: clientX, y: clientY, time: timeStamp };
}

/** Whether a press that began at `downAt` is the second half of a double tap, and on something else than the first. */
function isStray(press: Press, downAt: number, last: Press): boolean {
  const isSoon = downAt - last.time < DOUBLE_TAP_MS;
  const isThere = Math.hypot(press.x - last.x, press.y - last.y) < DOUBLE_TAP_PX;
  const isTheSame = press.thing === last.thing && press.about === last.about;
  return isSoon && isThere && !isTheSame;
}

function guard(focus: HTMLElement): void {
  /** The last press that counted. */
  let last: Press | null = null;
  /** When the finger or the mouse came down. By the time it goes up, something else can lie there. */
  let downAt = 0;

  const isHeld = (event: MouseEvent): boolean => {
    const press = pressOf(event);
    return press !== null && last !== null && isStray(press, downAt, last);
  };
  const onDown = (event: MouseEvent) => {
    downAt = event.timeStamp;
  };
  // A field that lies there would take the keyboard already now.
  const onMouseDown = (event: MouseEvent) => {
    if (isHeld(event)) event.preventDefault();
  };
  const onClick = (event: MouseEvent) => {
    // One by the keyboard is no tap.
    if (event.detail === 0) return;
    if (isHeld(event)) {
      event.preventDefault();
      event.stopPropagation();
    } else {
      last = pressOf(event) ?? last;
    }
  };

  // It hears of each before the element that is pressed.
  focus.addEventListener('pointerdown', onDown, true);
  focus.addEventListener('mousedown', onMouseDown, true);
  focus.addEventListener('click', onClick, true);
}

/** For the outermost element of Focus, so that it goes for the sheets as well, and in a window of its own. */
export function useDoubleTapGuard(focus: RefObject<HTMLElement>): void {
  useLayoutEffect(() => {
    if (focus.current) guard(focus.current);
  }, []);
}
