/**
 * The ground of the islands: the line of a hill, and where on it everything stands.
 *
 * A place is measured from the middle of the island at the water, so that the same hill can be drawn
 * large in front and small on the horizon.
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

/** The first island has the sea to itself, and lies wide. */
const FIRST: Hill = {
  line: 'M-124 0c28-22 62-32 124-32s96 10 124 32',
  lighthouse: [30, -32],
  hut: [-50, -25],
  dock: [-110, 3],
  garden: [[86, -20], [108, -19], [66, -18]],
  observatory: [-8, -30],
  fire: [-86, -14],
};

/** The later ones take turns. They are narrower, to leave the horizon in sight. */
const LATER: readonly Hill[] = [
  // A headland: steep towards the open sea.
  {
    line: 'M-102 0c3-10 4-31 26-32 54-4 124 10 178 32',
    lighthouse: [-66, -32],
    hut: [16, -22],
    dock: [-102, 3],
    garden: [[48, -17], [70, -13], [91, -10]],
    observatory: [-26, -30],
    fire: [58, -2],
  },
  // Two hills with a hollow between them.
  {
    line: 'M-102 0c12-20 30-32 52-32 26 0 34 15 54 16 18 1 24-10 44-10 24 0 42 10 54 26',
    lighthouse: [48, -26],
    hut: [4, -12],
    dock: [92, 3],
    garden: [[-71, -22], [-91, -13], [78, -16]],
    observatory: [-43, -30],
    fire: [-24, -16],
  },
  // Flat land around a knoll.
  {
    line: 'M-102 0c14-9 24-13 36-14 14-2 20-21 42-21s30 17 48 20c26 3 54 6 78 15',
    lighthouse: [-24, -35],
    hut: [30, -10],
    dock: [92, 3],
    garden: [[-64, -12], [-86, -6], [93, -5]],
    observatory: [67, -9],
    fire: [-48, -5],
  },
];

/** The ground of an island, by its number. */
export function hillOf(number: number): Hill {
  return number === 1 ? FIRST : (LATER[(number - 2) % LATER.length] as Hill);
}
