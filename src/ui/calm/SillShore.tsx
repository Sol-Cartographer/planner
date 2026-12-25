import { useEffect, useRef, useState } from 'preact/hooks';

import { islandInWords, islandNumber, stars, structures } from '../../core/island.ts';
import type { Progress, Structure } from '../../core/types.ts';
import { DoneTodayLink } from '../DoneToday.tsx';
import { rewardMarks } from '../format.ts';
import { FarIsland } from '../scenes.tsx';
import type { CalmModel } from './model.ts';
import { SillPutAway } from './SillPutAway.tsx';

const DRAWER_ID = 'focus-sill-put-away';

/** The horizon drawing's own units. Its bottom edge is the ground the buildings stand on. */
const HORIZON = { width: 160, height: 40 } as const;

/**
 * The five buildings as silhouettes standing on the horizon, left to right.
 * `top` is each one's highest point, which the staged reveal measures from.
 */
const SKYLINE: Record<Structure['id'], { top: number; d: string }> = {
  dock: { top: 33, d: 'M4 33h26v3H4zM8 36h3v4H8zM23 36h3v4h-3z' },
  hut: { top: 22, d: 'M34 40V30l12-8 12 8v10z' },
  observatory: { top: 19, d: 'M64 40v-9a12 12 0 0 1 24 0v9z' },
  lighthouse: { top: 5, d: 'M97 40l2.5-22h7l2.5 22zM98 15h10v3H98zM100 9h6v6h-6zM99 9l4-4 4 4z' },
  garden: {
    top: 19,
    d: 'M121 27a5 5 0 1 0 10 0 5 5 0 1 0-10 0zM125 31h2v9h-2zM133 24a5 5 0 1 0 10 0 5 5 0 1 0-10 0zM137 28h2v12h-2zM145 28a5 5 0 1 0 10 0 5 5 0 1 0-10 0zM149 32h2v8h-2z',
  },
};

/** Where the stars sit in the strip's sky, clear of the lighthouse. Stone earned lights them in this order. */
const HORIZON_STARS: ReadonlyArray<readonly [number, number]> = [
  [40, 6], [124, 10], [72, 4], [148, 5], [14, 9], [86, 12],
  [56, 13], [136, 14], [26, 4], [116, 4], [4, 15], [157, 13],
];

/** How wide the finished islands look, the nearest first. The rest are out of sight. */
const FAR_WIDTHS = [28, 22, 17];

/**
 * The last strip of the screen: the island as a row of silhouettes on a
 * horizon line, with the timber and stone that built it. Under it, a drawer
 * holding everything that is put away.
 */
export function SillShore({ model }: { model: CalmModel }) {
  const { state, hasPutAway } = model;
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDivElement>(null);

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
          <Horizon progress={state.progress} />
          {state.phase === 'won' && state.reward && (
            <span class="sill__drops" aria-hidden="true">
              {rewardMarks(state.reward).map((kind, index) => (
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
        {hasPutAway && (
          <button type="button" class="focus-link" aria-expanded={open} aria-controls={DRAWER_ID} onClick={() => setOpen(!open)}>
            <span>Put away</span>
            <Chevron />
          </button>
        )}
        <DoneTodayLink session={model.session} />
      </div>

      {open && hasPutAway && (
        <div id={DRAWER_ID} ref={drawer} class="sill__drawer">
          <SillPutAway model={model} />
        </div>
      )}
    </footer>
  );
}

/** The islands, small enough for a 48 px strip: the one in front, and past it the finished ones. */
function Horizon({ progress: { timber, stone } }: { progress: Progress }) {
  const number = islandNumber(timber);
  // Every second island lies the other way round, with its sky, so that no star goes behind the lighthouse.
  const turned = number % 2 === 0 ? `matrix(-1 0 0 1 ${HORIZON.width} 0)` : undefined;

  return (
    <div class="sill__sea">
      <svg
        role="img"
        aria-label={islandInWords(timber)}
        viewBox={`0 0 ${HORIZON.width} ${HORIZON.height}`}
        width={HORIZON.width}
        height={HORIZON.height}
      >
        <g transform={turned}>
          {HORIZON_STARS.slice(0, stars(stone)).map(([x, y]) => (
            <circle class="sill__star" cx={x} cy={y} r="1" />
          ))}
          {structures(timber).map((structure) => (
            <Silhouette structure={structure} />
          ))}
        </g>
      </svg>
      {FAR_WIDTHS.slice(0, number - 1).map((width, nth) => (
        <svg class="sill__far" aria-hidden="true" viewBox="-14 -14 28 14" width={width}>
          <FarIsland number={number - 1 - nth} />
        </svg>
      ))}
    </div>
  );
}

/**
 * A building of the island in front. It is always there as a faint outline of what is coming, and is
 * filled in from the ground up as its stages are built, so the strip only ever gains.
 */
function Silhouette({ structure: { id, built, stages } }: { structure: Structure }) {
  const { top, d } = SKYLINE[id];
  const builtHeight = (HORIZON.height - top) * (built / stages);
  const builtFrom = HORIZON.height - builtHeight;
  return (
    <g>
      <path class="sill__ghost" d={d} />
      {builtHeight > 0 && (
        // A nested viewport clips what is drawn in it, so this shows the building only as high as it is built.
        <svg y={builtFrom} width={HORIZON.width} height={builtHeight} viewBox={`0 ${builtFrom} ${HORIZON.width} ${builtHeight}`}>
          <path class="sill__built" d={d} />
        </svg>
      )}
    </g>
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
