/**
 * The ground of the island: the line of its hill, and where on it everything stands.
 *
 * A place is measured from the middle of the island at the water.
 */

export type Place = readonly [x: number, y: number];

export interface Hill {
  line: string;
  lighthouse: Place;
  hut: Place;
  dock: Place;
  garden: readonly Place[];
  observatory: Place;
  fire: Place;
}

export const HILL: Hill = {
  line: 'M-124 0c28-22 62-32 124-32s96 10 124 32',
  lighthouse: [30, -32],
  hut: [-50, -25],
  dock: [-110, 3],
  garden: [[86, -20], [108, -19], [66, -18]],
  observatory: [-8, -30],
  fire: [-86, -14],
};
