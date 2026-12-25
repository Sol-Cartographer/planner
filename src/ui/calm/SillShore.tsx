import { useEffect, useRef, useState } from 'preact/hooks';

import type { Reward, Structure } from '../../core/types.ts';
import type { CalmModel } from './model.ts';
import { SillPutAway } from './SillPutAway.tsx';

/** The most falling marks one win draws, so a large reward cannot crowd the strip. */
const MAX_DROPS = 6;

const DRAWER_ID = 'focus-sill-put-away';

/** The horizon drawing's own units. Its bottom edge is the ground the buildings stand on. */
const HORIZON = { width: 160, height: 40 } as const;

/**
 * The five buildings as silhouettes standing on the horizon, left to right.
 * `top` is each one's highest point, which the staged reveal measures from.
 */
const SKYLINE: ReadonlyArray<{ id: Structure['id']; top: number; d: string }> = [
  { id: 'dock', top: 33, d: 'M4 33h26v3H4zM8 36h3v4H8zM23 36h3v4h-3z' },
  { id: 'hut', top: 22, d: 'M34 40V30l12-8 12 8v10z' },
  { id: 'observatory', top: 19, d: 'M64 40v-9a12 12 0 0 1 24 0v9z' },
  { id: 'lighthouse', top: 5, d: 'M97 40l2.5-22h7l2.5 22zM98 15h10v3H98zM100 9h6v6h-6zM99 9l4-4 4 4z' },
  {
    id: 'garden',
    top: 19,
    d: 'M121 27a5 5 0 1 0 10 0 5 5 0 1 0-10 0zM125 31h2v9h-2zM133 24a5 5 0 1 0 10 0 5 5 0 1 0-10 0zM137 28h2v12h-2zM145 28a5 5 0 1 0 10 0 5 5 0 1 0-10 0zM149 32h2v8h-2z',
  },
];

/** Where the stars sit in the strip's sky, clear of the lighthouse. Stone earned lights them in this order. */
const HORIZON_STARS: ReadonlyArray<readonly [number, number]> = [
  [40, 6], [124, 10], [72, 4], [148, 5], [14, 9], [86, 12],
  [56, 13], [136, 14], [26, 4], [116, 4], [4, 15], [157, 13],
];

/**
 * The last strip of the screen: the island as a row of silhouettes on a
 * horizon line, with the timber and stone that built it. Under it, the way
 * into Look and a drawer holding everything that is put away.
 */
export function SillShore({ model }: { model: CalmModel }) {
  const { state, session, island, putAway } = model;
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDivElement>(null);
  const hasPutAway = putAway > 0;

  // The drawer opens below the last line of the page, so it is brought into view when it does.
  useEffect(() => {
    if (open) drawer.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  // A drawer emptied while it is open closes, so it cannot spring open by itself the next time something is put away.
  useEffect(() => {
    if (!hasPutAway) setOpen(false);
  }, [hasPutAway]);

  return (
    <footer class="sill__shore">
      {state.look.parts.island && (
        <div class="sill__horizon">
          <Horizon structures={island.structures} stars={island.stars} />
          {state.phase === 'won' && state.reward && (
            <span class="sill__drops" aria-hidden="true">
              {dropKinds(state.reward).map((kind, index) => (
                <span class="sill__drop" data-kind={kind} style={{ '--sill-nth': String(index) }} />
              ))}
            </span>
          )}
          <p class="sill__counts">
            <span>Timber {state.progress.timber}</span>
            <span>Stone {state.progress.stone}</span>
          </p>
        </div>
      )}

      <div class="sill__foot">
        {/* With nothing put away there is no drawer to open, so only Look is offered. */}
        {hasPutAway && (
          <button type="button" class="focus-link sill__away-toggle" aria-expanded={open} aria-controls={DRAWER_ID} onClick={() => setOpen(!open)}>
            <span>{putAway} put away</span>
            <Chevron />
          </button>
        )}
        <button type="button" class="focus-link sill__look" onClick={() => session.openSheet('look')}>
          Look
        </button>
      </div>

      {open && hasPutAway && (
        <div id={DRAWER_ID} ref={drawer} class="sill__drawer">
          <SillPutAway model={model} />
        </div>
      )}
    </footer>
  );
}

/** One mark for each piece of timber and stone a win paid, in the order they fall. */
function dropKinds(reward: Reward): Array<'timber' | 'stone'> {
  const timber = Array.from({ length: reward.timber }, () => 'timber' as const);
  const stone = Array.from({ length: reward.stone }, () => 'stone' as const);
  return [...timber, ...stone].slice(0, MAX_DROPS);
}

/**
 * The island, small enough for a 48 px strip. Every building is always there
 * as a faint outline of what is coming, and is filled in from the ground up as
 * its stages are built, so the strip only ever gains.
 */
function Horizon({ structures, stars }: { structures: readonly Structure[]; stars: number }) {
  const builtNames = structures.filter((structure) => structure.built > 0).map((structure) => structure.name.toLowerCase());

  return (
    <svg
      class="sill__island"
      role="img"
      aria-label={builtNames.length > 0 ? `Your island, with ${builtNames.join(', ')}` : 'Your island, waiting to be built'}
      viewBox={`0 0 ${HORIZON.width} ${HORIZON.height}`}
      width={HORIZON.width}
      height={HORIZON.height}
    >
      {HORIZON_STARS.slice(0, stars).map(([x, y]) => (
        <circle class="sill__star" cx={x} cy={y} r="1" />
      ))}
      {SKYLINE.map((building) => {
        const structure = structures.find((candidate) => candidate.id === building.id);
        const builtShare = structure ? structure.built / structure.stages : 0;
        const builtHeight = (HORIZON.height - building.top) * builtShare;
        const builtFrom = HORIZON.height - builtHeight;
        return (
          <g>
            <path class="sill__ghost" d={building.d} />
            {builtHeight > 0 && (
              // A nested viewport clips what is drawn in it, so this shows the building only as high as it is built.
              <svg y={builtFrom} width={HORIZON.width} height={builtHeight} viewBox={`0 ${builtFrom} ${HORIZON.width} ${builtHeight}`}>
                <path class="sill__built" d={building.d} />
              </svg>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** The small arrowhead on the drawer's key. It turns over while the drawer is open. */
function Chevron() {
  return (
    <svg class="sill__chevron" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 4.5l3 3 3-3" />
    </svg>
  );
}
