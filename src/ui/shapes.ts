/**
 * Shapes.
 *
 * A shape is a handful of `border-radius` values, from which every corner in the
 * stylesheets takes one. It is a separate choice from layout and colour, so any shape
 * goes with any design. Shapes stay within `border-radius` (which allows uneven
 * and elliptical corners) because a clipped outline would cut off the shadows
 * that give the keys their depth.
 *
 * What lies inside something is never rounder than what is round it, so a well is
 * a little rounder than its keys, and a panel at least as round as the boxes on it.
 */
export interface Shape {
  id: string;
  name: string;
  /** What is pressed or typed in. */
  key: string;
  /** A group that keys lie in. */
  well: string;
  /** What is too small for the corners of a key: a tick box, the timer's bar. */
  mark: string;
  /** A block of the Day, a card, a tile. One length, because other corners are worked out from it. */
  box: string;
  /** What all of it lies on: a sheet, a module, the display. One length as well. */
  panel: string;
}

/** Leaves every design's own corners as its designer drew them. */
export const DESIGNED_SHAPE_ID = 'designed';

export const SHAPES: readonly Shape[] = [
  { id: 'pill', name: 'Pill', key: '999px', well: '32px', mark: '999px', box: '23px', panel: '40px' },
  { id: 'square', name: 'Square', key: '3px', well: '5px', mark: '1px', box: '3px', panel: '6px' },
  { id: 'leaf', name: 'Leaf', key: '20px 4px 20px 4px', well: '24px 8px 24px 8px', mark: '8px 2px 8px 2px', box: '20px', panel: '26px' },
  { id: 'arch', name: 'Arch', key: '20px 20px 4px 4px', well: '24px 24px 8px 8px', mark: '8px 8px 2px 2px', box: '20px', panel: '26px' },
  {
    id: 'pebble',
    name: 'Pebble',
    key: '22px 16px 24px 18px / 15px 20px 16px 19px',
    well: '26px 20px 28px 22px / 19px 24px 20px 23px',
    mark: '8px 6px 9px 7px / 6px 8px 6px 7px',
    box: '24px',
    panel: '30px',
  },
  { id: 'tag', name: 'Tag', key: '4px 28px 28px 4px', well: '8px 32px 32px 8px', mark: '2px 10px 10px 2px', box: '28px', panel: '34px' },
  { id: 'tall-arch', name: 'Tall arch', key: '32px 32px 6px 6px', well: '36px 36px 10px 10px', mark: '11px 11px 3px 3px', box: '32px', panel: '38px' },
  { id: 'bookmark', name: 'Bookmark', key: '6px 24px 24px 6px', well: '10px 28px 28px 10px', mark: '3px 9px 9px 3px', box: '24px', panel: '30px' },
  { id: 'cushion', name: 'Cushion', key: '18% / 36%', well: '24px / 18px', mark: '6px', box: '20px', panel: '28px' },
];

/** The shape with this id, or null for "as designed" and for ids that no longer exist. */
export function shapeById(id: string): Shape | null {
  return SHAPES.find((shape) => shape.id === id) ?? null;
}

/** The values the stylesheets read. Without them each corner is the one its design gave it. */
export function shapeStyle({ key, well, mark, box, panel }: Shape): Record<string, string> {
  return { '--shape-key': key, '--shape-well': well, '--shape-mark': mark, '--shape-box': box, '--shape-panel': panel };
}
