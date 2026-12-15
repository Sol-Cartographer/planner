import type { Designer } from './themes.ts';

/**
 * Button shapes.
 *
 * A shape is one `border-radius` value applied to everything that can be
 * pressed. It is a separate choice from layout and colour, so any shape goes
 * with any design. Shapes stay within `border-radius` (which allows uneven
 * and elliptical corners) because a clipped outline would cut off the shadows
 * that give the keys their depth.
 */
export interface Shape {
  id: string;
  name: string;
  by: Designer;
  /** Any valid CSS `border-radius` value. */
  radius: string;
}

/** Leaves every design's own corners as its designer drew them. */
export const DESIGNED_SHAPE_ID = 'designed';

export const SHAPES: readonly Shape[] = [
  { id: 'pill', name: 'Pill', by: 'Fable', radius: '999px' },
  { id: 'square', name: 'Square', by: 'Fable', radius: '3px' },
  { id: 'leaf', name: 'Leaf', by: 'Fable', radius: '20px 4px 20px 4px' },
  { id: 'arch', name: 'Arch', by: 'Neon', radius: '20px 20px 4px 4px' },
  { id: 'pebble', name: 'Pebble', by: 'Neon', radius: '22px 16px 24px 18px / 15px 20px 16px 19px' },
  { id: 'tag', name: 'Tag', by: 'Neon', radius: '4px 28px 28px 4px' },
  { id: 'tall-arch', name: 'Tall arch', by: 'Astra', radius: '32px 32px 6px 6px' },
  { id: 'bookmark', name: 'Bookmark', by: 'Astra', radius: '6px 24px 24px 6px' },
  { id: 'cushion', name: 'Cushion', by: 'Astra', radius: '18% / 36%' },
];

/** The shape with this id, or null for "as designed" and for ids that no longer exist. */
export function shapeById(id: string): Shape | null {
  return SHAPES.find((shape) => shape.id === id) ?? null;
}
