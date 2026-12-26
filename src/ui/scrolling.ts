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
