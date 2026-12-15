/**
 * The island: what the user's timber and stone have built.
 *
 * The island is drawn from the totals alone, so it can never be out of step
 * with them. Totals only grow, so nothing on the island is ever unbuilt.
 */

import type { Structure } from './types.ts';

/** Timber needed to build one stage of any building. */
export const TIMBER_PER_STAGE = 2;

/** The most stars the sky holds; stone beyond this is kept but adds no more. */
export const MAX_STARS = 12;

/** The buildings in the order they are built, each with its number of stages. */
const BUILDINGS: readonly Omit<Structure, 'built'>[] = [
  { id: 'lighthouse', name: 'Lighthouse', stages: 3 },
  { id: 'hut', name: 'Hut', stages: 2 },
  { id: 'dock', name: 'Dock', stages: 2 },
  { id: 'garden', name: 'Garden', stages: 3 },
  { id: 'observatory', name: 'Observatory', stages: 3 },
];

/**
 * Every building and how many of its stages are built.
 * Stages are bought in order with the total timber ever earned: one building
 * is completed before the next is begun, so there is always one clear thing
 * being built.
 */
export function structures(timber: number): Structure[] {
  let stagesLeft = Math.max(0, Math.floor(timber / TIMBER_PER_STAGE));
  return BUILDINGS.map((building) => {
    const built = Math.min(building.stages, stagesLeft);
    stagesLeft -= built;
    return { ...building, built };
  });
}

/**
 * The building being worked on and the timber still missing for its next
 * stage, or null when everything is built. Lets the screen say how close the
 * next visible change is.
 */
export function nextStage(timber: number): { structure: Structure; timberNeeded: number } | null {
  const structure = structures(timber).find((candidate) => candidate.built < candidate.stages);
  if (structure === undefined) return null;

  const timberTowardsStage = Math.max(0, timber) % TIMBER_PER_STAGE;
  return { structure, timberNeeded: TIMBER_PER_STAGE - timberTowardsStage };
}

/**
 * One line saying what the next timber goes towards. A building that is already begun stands in the
 * picture and is named among what is built, so the line asks for "more of" it; calling it "next"
 * would read as if it were not there yet.
 */
export function nextLine(timber: number): string {
  const next = nextStage(timber);
  if (next === null) return 'Everything on the island is built.';

  const name = next.structure.name.toLowerCase();
  const what = next.structure.built > 0 ? `more of the ${name}` : `the ${name}`;
  return `Next on the island: ${what}, ${next.timberNeeded} timber away.`;
}

/** How many stars are in the island's sky: one per stone, up to `MAX_STARS`. */
export function stars(stone: number): number {
  return Math.max(0, Math.min(stone, MAX_STARS));
}
