/** Where the keyboard finds a place: in the first of these that is on screen. */
const PLACES = [
  // The field a sheet has marked for it, or else the sheet itself.
  '.focus-sheet [data-keyboard]',
  '.focus-sheet__panel',
  // The switch says which screen this is. Three designs have none.
  '.focus-head [aria-pressed="true"]',
  '.focus__scroll',
];

/**
 * Draws, and gives the keyboard a place in Focus again when what had it there is gone. Many a key goes away with its
 * own press, and the browser then leaves the keyboard nowhere: the next Tab would begin outside Focus.
 */
export function drawKeepingKeyboard(draw: () => void, page: Document = document): void {
  const focus = page.activeElement?.closest('.focus');
  draw();
  if (!focus || page.activeElement !== page.body) return;
  for (const place of PLACES) {
    const found = focus.querySelector<HTMLElement>(place);
    if (found) return found.focus({ preventScroll: true });
  }
}
