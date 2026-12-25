import { islandInWords, islandNumber, stars, structures } from '../core/island.ts';
import type { Progress, Structure } from '../core/types.ts';
import { hillOf } from './hills.ts';
import type { Place } from './hills.ts';

/**
 * The drawings: the islands, the boat crossing and the burning rim.
 *
 * All three are inline SVG coloured from the theme, so they follow every
 * theme and need no image files.
 */

/** Where the first twelve stars sit in the sky. Stone earned lights them in this order. */
const STAR_POSITIONS: readonly Place[] = [
  [28, 26], [74, 14], [120, 34], [236, 18], [288, 40], [262, 12],
  [52, 52], [152, 16], [206, 38], [304, 20], [96, 44], [18, 60],
];

const HORIZON = 126;

/** Where the finished islands stand on the horizon and how large they look, the nearest first. The rest are out of sight. */
const FAR_PLACES = [
  { x: 21, size: 1 },
  { x: 48, size: 0.78 },
  { x: 70, size: 0.6 },
  { x: 87, size: 0.46 },
];

const at = ([x, y]: Place) => `translate(${x} ${y})`;

function builtStages(buildings: readonly Structure[], id: Structure['id']): number {
  return buildings.find((building) => building.id === id)?.built ?? 0;
}

/** The island in front, and the finished ones on the horizon. Each building appears a stage at a time and is never taken away. */
export function IslandScene({ progress: { timber, stone } }: { progress: Progress }) {
  const number = islandNumber(timber);
  const hill = hillOf(number);
  const buildings = structures(timber);
  const lighthouse = builtStages(buildings, 'lighthouse');
  const hut = builtStages(buildings, 'hut');
  const dock = builtStages(buildings, 'dock');
  const garden = builtStages(buildings, 'garden');
  const observatory = builtStages(buildings, 'observatory');

  return (
    <svg
      class="focus-island"
      role="img"
      aria-label={islandInWords(timber)}
      viewBox="0 0 320 170"
      fill="none"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <g class="focus-island__quiet">
        {STAR_POSITIONS.slice(0, stars(stone)).map(([x, y]) => (
          <path d={`M${x} ${y}h.01`} stroke-width="2.5" />
        ))}
        <path d="M8 150h46M70 150h84M172 150h60M250 150h62" />
        <path d="M30 162h70M124 162h96M240 162h50" />
        {number > 1 && <path d={`M4 ${HORIZON}h96`} stroke-width="1" />}
      </g>

      {FAR_PLACES.slice(0, number - 1).map(({ x, size }, nth) => (
        <g transform={`translate(${x} ${HORIZON}) scale(${size})`}>
          <FarIsland number={number - 1 - nth} />
        </g>
      ))}

      {/* The first island lies in the middle. The later ones lie to the side, so that the horizon is in sight. */}
      <g transform={at([number === 1 ? 160 : 206, 138])}>
        <path d={hill.line} />

        <g transform={at(hill.dock)}>
          {dock >= 1 && <path d="M-10 0v10M10 0v10" />}
          {dock >= 2 && <path d="M-20 0h38" />}
        </g>

        <g transform={at(hill.hut)}>
          {hut >= 1 && <path d="M-14 0v-16h28v16" />}
          {hut >= 2 && <path d="M-18-15l18-13 18 13M-4 0v-9h8v9" />}
        </g>

        <g transform={at(hill.observatory)}>
          {observatory >= 1 && <path d="M-12 0v-10h24v10" />}
          {observatory >= 2 && <path d="M-12-10a12 12 0 0 1 24 0" />}
          {observatory >= 3 && <path d="M0-19l11-10" />}
        </g>

        <g transform={at(hill.lighthouse)}>
          {lighthouse >= 1 && <path d="M-12 0l2.5-22h19l2.5 22" />}
          {lighthouse >= 2 && <path d="M-9.5-22l2.5-22h14l2.5 22M-9-22h18" />}
          {lighthouse >= 3 && (
            <g>
              <path d="M-7-44v-9h14v9M-9-53l9-8 9 8" />
              <circle class="focus-island__glow" cy="-48.5" r="2.5" />
              <path class="focus-island__glow" d="M13-51l16-5M13-46l16 5M-13-51l-16-5M-13-46l-16 5" />
            </g>
          )}
        </g>

        {hill.garden.slice(0, garden).map((tree) => (
          <g transform={at(tree)}>
            <path d="M0 0v-16" />
            <circle cy="-24" r="9" />
          </g>
        ))}

        {/* The camp fire is always lit: a quiet week leaves it burning, nothing more. */}
        <path class="focus-island__glow" transform={at(hill.fire)} d="M-4 0l4-9 4 9" />
      </g>
    </svg>
  );
}

/**
 * A finished island from afar: its own hill, a little taller than it would look, and its lighthouse, lit.
 * It is 28 wide and 14 high, around the middle of its foot.
 */
export function FarIsland({ number }: { number: number }) {
  const { line, lighthouse } = hillOf(number);
  return (
    <g class="focus-far" transform="scale(0.11 0.16)">
      <path class="focus-far__hill" d={line} stroke-width="9" />
      <g transform={at(lighthouse)}>
        <path d="M-10 0l4-36h12l4 36z" />
        <ellipse class="focus-far__light" cy="-46" rx="12.7" ry="8.75" />
      </g>
    </g>
  );
}

const CROSSING_START = 52;
const CROSSING_END = 262;
const WATERLINE = 74;

/** The paper boat, drawn around the origin so it can be placed and mirrored. */
function Boat() {
  return <path d="M-11 0h22l-5 6h-12zM0 0v-13l8 11zM0 0v-9l-6 7z" />;
}

/**
 * Cove's timer: a paper boat crossing still water towards the island.
 * `elapsed` runs from 0 at the jetty to 1 at the far shore.
 */
export function Crossing({ elapsed }: { elapsed: number }) {
  const x = CROSSING_START + (CROSSING_END - CROSSING_START) * elapsed;
  // The reflection is the boat flipped and cut into thin strips, each nudged sideways.
  const strips = [0, 1, 2, 3, 4, 5];

  return (
    <svg class="focus-crossing" role="img" aria-label="A paper boat crossing to the island" viewBox="0 0 342 108" preserveAspectRatio="xMidYMid slice">
      <rect class="focus-crossing__sky" width="342" height={WATERLINE} />
      <rect class="focus-crossing__water" y={WATERLINE} width="342" height={108 - WATERLINE} />

      <g class="focus-crossing__far">
        <path d="M228 74c14-20 34-30 58-30s44 10 56 30z" />
        <circle cx="284" cy="38" r="11" />
        <circle cx="304" cy="44" r="9" />
        <circle cx="264" cy="46" r="8" />
      </g>
      <g class="focus-crossing__near">
        <path d="M0 74V60h30v6h14v8z" />
        <path d="M34 66v14M22 60v20" stroke-width="2" fill="none" />
      </g>

      <path class="focus-crossing__route" d={`M${CROSSING_START} ${WATERLINE + 9}H${CROSSING_END}`} stroke-dasharray="1 7" stroke-linecap="round" fill="none" />

      <g class="focus-crossing__boat" style={{ transform: `translate(${x}px, ${WATERLINE + 2}px)` }}>
        <Boat />
      </g>

      <defs>
        {strips.map((strip) => (
          <clipPath id={`focus-ripple-${strip}`}>
            <rect x="0" y={WATERLINE + 3 + strip * 3} width="342" height="2" />
          </clipPath>
        ))}
      </defs>
      {/* The shoreline: the card's own surface rising in a soft curve to meet the water. */}
      <path class="focus-crossing__shore" d="M0 108v-7c58-7 118 5 178 0s112-6 164 1v6z" />

      {strips.map((strip) => (
        <g clip-path={`url(#focus-ripple-${strip})`}>
          <g
            class="focus-crossing__reflection"
            style={{ transform: `translate(${x + (strip % 2 === 0 ? 1.5 : -1.5)}px, ${WATERLINE + 4}px) scaleY(-1)` }}
          >
            <Boat />
          </g>
        </g>
      ))}
    </svg>
  );
}

/**
 * Lantern's timer: a line of light that burns clockwise round the card's rim.
 * `elapsed` runs from 0 (unlit) to 1 (all the way round).
 */
export function Filament({ elapsed }: { elapsed: number }) {
  return (
    <svg class="focus-filament" aria-hidden="true" width="100%" height="100%">
      <rect pathLength="100" stroke-dasharray={`${Math.round(elapsed * 1000) / 10} 100`} fill="none" />
    </svg>
  );
}
