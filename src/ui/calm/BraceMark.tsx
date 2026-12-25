import type { ComponentChildren, RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

import type { Progress } from '../../core/types.ts';
import type { Timer } from '../session.ts';
import type { CalmModel } from './model.ts';

/** The brace is drawn in a gutter this wide with a line this heavy, both in CSS pixels. */
const GUTTER = 16;
const STROKE = 2;

/** The brace's line is measured in these units (SVG `pathLength`), so a share of the timer is a share of the line. */
const PATH_UNITS = 100;

/** A gap longer than the whole line, so a dash pattern never comes round to draw a second dash. */
const BEYOND_THE_LINE = 2 * PATH_UNITS;

const SECONDS_PER_MINUTE = 60;

type Material = 'timber' | 'stone';

/** How long each material's mark is as it travels down the brace, in path units: timber is a short plank, stone a round dot. */
const MARK_LENGTH: Record<Material, number> = { timber: 3, stone: 0 };

/** The most marks sent down the brace for one gain, and the pause between one setting off and the next. */
const MOST_MARKS = 6;
const MARK_STAGGER_MS = 140;

/**
 * Where the brace has to reach, in CSS pixels from the top of the pair it
 * gathers: `waist` is the middle of the gap between the two, `foot` the
 * bottom of the lower one.
 */
interface Reach {
  waist: number;
  foot: number;
}

/** Two things, one above the other, with the brace drawn down their left side. */
export function Braced({ model, upper, lower }: { model: CalmModel; upper: ComponentChildren; lower: ComponentChildren }) {
  const { progress, look } = model.state;
  const earned = useEarned(progress);
  const upperBox = useRef<HTMLDivElement>(null);
  const lowerBox = useRef<HTMLDivElement>(null);
  const reach = useReach(upperBox, lowerBox);

  return (
    <div class="brace__pair">
      {reach && <BraceMark reach={reach} traced={tracedShare(model)} earned={look.parts.island ? earned : null} />}
      <div ref={upperBox}>{upper}</div>
      <div ref={lowerBox}>{lower}</div>
    </div>
  );
}

/**
 * Measures the two boxes the brace gathers. The step wraps to any number of
 * lines and the key grows with its words, and an SVG path cannot be written
 * in percentages, so the brace is drawn from what the layout actually came to.
 *
 * A ResizeObserver reports once when it starts observing and again whenever
 * either box changes, each time before the frame is painted, so the brace is
 * never a frame behind the text. The offsets are read against `.brace__pair`,
 * which is positioned for the drawing's sake and so is their offset parent.
 */
function useReach(upper: RefObject<HTMLElement>, lower: RefObject<HTMLElement>): Reach | null {
  const [reach, setReach] = useState<Reach | null>(null);

  useLayoutEffect(() => {
    const above = upper.current;
    const below = lower.current;
    if (!above || !below) return;

    const measure = () => {
      const waist = (above.offsetTop + above.offsetHeight + below.offsetTop) / 2;
      const foot = below.offsetTop + below.offsetHeight;
      // A hidden pane measures as nothing; the last shape is kept until it is shown again.
      if (foot === 0) return;
      setReach((was) => (was?.waist === waist && was.foot === foot ? was : { waist, foot }));
    };

    const observer = new ResizeObserver(measure);
    observer.observe(above);
    observer.observe(below);
    return () => observer.disconnect();
  }, [upper, lower]);

  return reach;
}

/**
 * The brace itself: an opening curly brace whose two ends sit level with the
 * top of the upper box and the bottom of the lower one, and whose waist points
 * left at the gap between them.
 *
 * The same path is drawn up to three times: the quiet original, a trace over
 * it in the accent colour that is as long as the timer has run, and one short
 * mark for each material just earned, travelling from the top to the foot.
 */
function BraceMark({ reach, traced, earned }: { reach: Reach; traced: number | null; earned: Earned | null }) {
  const line = bracePath(reach);

  return (
    <svg
      class="brace__mark"
      width={GUTTER}
      height={reach.foot}
      fill="none"
      stroke-width={STROKE}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path class="brace__curve" d={line} />
      {/* Drawn at nothing, the trace is still its round cap, so the top of the brace takes the accent the moment the timer starts. */}
      {traced !== null && (
        <path
          class="brace__trace"
          d={line}
          pathLength={PATH_UNITS}
          stroke-dasharray={`${Math.round(traced * PATH_UNITS)} ${BEYOND_THE_LINE}`}
        />
      )}
      {earned && (
        <g key={earned.stamp}>
          {earned.marks.map((material, index) => (
            <path
              class="brace__mote"
              d={line}
              pathLength={PATH_UNITS}
              stroke-dasharray={`${MARK_LENGTH[material]} ${BEYOND_THE_LINE}`}
              style={{ animationDelay: `${index * MARK_STAGGER_MS}ms` }}
            />
          ))}
        </g>
      )}
    </svg>
  );
}

/**
 * Two mirrored cubic curves that meet at the waist. Each leaves its end
 * level, runs down the middle of the gutter and arrives at the waist level
 * again, which is what gives a brace its curl at both ends of each arm. The
 * arms are as long as the boxes they stand beside, so they are mirrored in
 * shape but seldom equal in length.
 *
 * Everything is kept half a line's width inside the gutter, so the round caps
 * and the point of the waist are not cut off at its edges.
 */
function bracePath({ waist, foot }: Reach): string {
  const inset = STROKE / 2;
  const ends = GUTTER - inset;
  const tip = inset;
  const top = inset;
  const bottom = foot - inset;
  return `M${ends} ${top}C${tip} ${top} ${ends} ${waist} ${tip} ${waist}C${ends} ${waist} ${tip} ${bottom} ${ends} ${bottom}`;
}

/** How much of the brace is traced, 0 to 1, or null when no timer has run on this card. */
function tracedShare({ state, card, showLine }: CalmModel): number | null {
  if (!card) return null;
  // A won step is traced to the foot whatever the look says: that is the win's mark, not a measure of time.
  if (state.phase === 'won') return 1;
  return state.phase === 'running' && state.timer && showLine ? minutesShare(state.timer) : null;
}

/** It moves once a minute, not once a second, so the page is still between the moments the time left changes. */
function minutesShare(timer: Timer): number {
  if (timer.total === 0) return 1;
  const wholeMinutes = Math.floor((timer.total - timer.left) / SECONDS_PER_MINUTE);
  return Math.min(1, (wholeMinutes * SECONDS_PER_MINUTE) / timer.total);
}

/** One gain of materials. `stamp` is new for every gain, so its marks are drawn afresh and travel once. */
interface Earned {
  stamp: number;
  marks: Material[];
}

/**
 * Watches the totals and reports each rise. A start, a finish and a comeback
 * are all paid by raising the totals, so this sees every one of them without
 * having to know which it was.
 */
function useEarned(progress: Progress): Earned | null {
  const [earned, setEarned] = useState<Earned | null>(null);
  const held = useRef({ timber: progress.timber, stone: progress.stone });

  useEffect(() => {
    // Totals only grow, but a vault edited by hand could lower one; that is not a gain.
    const timber = Math.max(0, progress.timber - held.current.timber);
    const stone = Math.max(0, progress.stone - held.current.stone);
    held.current = { timber: progress.timber, stone: progress.stone };
    if (timber + stone === 0) return;

    const marks = [...Array<Material>(timber).fill('timber'), ...Array<Material>(stone).fill('stone')];
    setEarned((last) => ({ stamp: (last?.stamp ?? 0) + 1, marks: marks.slice(0, MOST_MARKS) }));
  }, [progress.timber, progress.stone]);

  return earned;
}
