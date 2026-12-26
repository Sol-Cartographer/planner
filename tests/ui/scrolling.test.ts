import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { scrollTo } from '../../src/ui/scrolling.ts';

/** Where something 300 high that was at 100 is scrolled to for this part of it, with this much lying over its edges. */
function scrolledTo([offsetTop, offsetHeight]: [number, number], covered: string): number {
  Object.assign(globalThis, { getComputedStyle: () => ({ scrollPaddingTop: covered, scrollPaddingBottom: covered }) });
  const scroller = { clientHeight: 300, scrollTop: 100 };
  scrollTo(scroller as HTMLElement, { offsetTop, offsetHeight } as HTMLElement);
  return scroller.scrollTop;
}

describe('what scrolls', () => {
  const parts: [string, [top: number, height: number], string, number][] = [
    ['stays where it is for a part that is in sight', [150, 200], 'auto', 100],
    ['goes down as far as it must to show the end of a part', [150, 270], 'auto', 120],
    ['goes up to the beginning of a part', [60, 100], 'auto', 60],
    ['goes no further than the beginning of a part that is too tall', [150, 900], 'auto', 150],
    ['keeps a part clear of what lies over its edges', [220, 130], '80px', 130],
  ];
  for (const [what, part, covered, place] of parts) {
    it(what, () => assert.equal(scrolledTo(part, covered), place));
  }
});
