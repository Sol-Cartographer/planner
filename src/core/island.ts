/**
 * The islands: what the user's timber and stone have built.
 *
 * They are drawn from the totals alone, so they can never be out of step
 * with them. Totals only grow, so nothing is ever unbuilt: a finished island
 * goes to the horizon, and the next timber begins another.
 */

import type { Structure } from './types.ts';

/** Timber needed to build one stage of any building. */
export const TIMBER_PER_STAGE = 2;

/** The most stars the sky holds; stone beyond this is kept but adds no more. */
export const MAX_STARS = 12;

/** The buildings in the order they are built on the first island, each with its number of stages. */
const BUILDINGS: readonly Omit<Structure, 'built'>[] = [
  { id: 'lighthouse', name: 'Lighthouse', stages: 3 },
  { id: 'hut', name: 'Hut', stages: 2 },
  { id: 'dock', name: 'Dock', stages: 2 },
  { id: 'garden', name: 'Garden', stages: 3 },
  { id: 'observatory', name: 'Observatory', stages: 3 },
];

const STAGES_PER_ISLAND = BUILDINGS.reduce((sum, { stages }) => sum + stages, 0);

function stagesBuilt(timber: number): number {
  return Math.max(0, Math.floor(timber / TIMBER_PER_STAGE));
}

/**
 * Which island is in front, 1 for the first; all before it are finished. A finished one stays in front
 * until the first stage of the next can be drawn, so that there is always something built to look at.
 */
export function islandNumber(timber: number): number {
  return Math.max(1, Math.ceil(stagesBuilt(timber) / STAGES_PER_ISLAND));
}

/** The lighthouse comes first on every island. What follows it takes turns, so that none is built quite like the last. */
function buildingsOf(number: number) {
  const others = BUILDINGS.slice(1);
  const turn = (number - 1) % others.length;
  return [...BUILDINGS.slice(0, 1), ...others.slice(turn), ...others.slice(0, turn)];
}

/**
 * Every building of the island in front and how many of its stages are built.
 * Stages are bought in order with the total timber ever earned: one building
 * is completed before the next is begun, so there is always one clear thing
 * being built.
 */
export function structures(timber: number): Structure[] {
  const number = islandNumber(timber);
  let stagesLeft = stagesBuilt(timber) - (number - 1) * STAGES_PER_ISLAND;
  return buildingsOf(number).map((building) => {
    const built = Math.min(building.stages, stagesLeft);
    stagesLeft -= built;
    return { ...building, built };
  });
}

/**
 * One line saying what the next timber goes towards. A building that is already begun stands in the
 * picture and is named among what is built, so the line asks for "more of" it; calling it "next"
 * would read as if it were not there yet. A later island is called new, so that nobody looks on it
 * for what they built before.
 */
export function nextLine(timber: number): string {
  const away = `${TIMBER_PER_STAGE - (Math.max(0, timber) % TIMBER_PER_STAGE)} timber away`;
  const next = structures(timber).find(({ built, stages }) => built < stages);
  if (next === undefined) return `This island is finished, and a new one is ${away}.`;

  const name = next.name.toLowerCase();
  const what = next.built > 0 ? `more of the ${name}` : `the ${name}`;
  return `Next on the ${islandNumber(timber) > 1 ? 'new island' : 'island'}: ${what}, ${away}.`;
}

const LIST = new Intl.ListFormat('en-GB');
const ORDER = new Intl.PluralRules('en-GB', { type: 'ordinal' });
const ORDER_ENDINGS: Partial<Record<Intl.LDMLPluralRule, string>> = { one: 'st', two: 'nd', few: 'rd' };

/** `2nd`, `3rd`, `12th`. */
export function ordinal(number: number): string {
  return `${number}${ORDER_ENDINGS[ORDER.select(number)] ?? 'th'}`;
}

/** The picture in words, for someone who hears the screen. */
export function islandInWords(timber: number): string {
  const number = islandNumber(timber);
  const finished = number - 1;
  const built = structures(timber)
    .filter((structure) => structure.built > 0)
    .map(({ name }) => `${name.startsWith('O') ? 'an' : 'a'} ${name.toLowerCase()}`);
  const inFront = built.length > 0 ? `with ${LIST.format(built)}` : 'waiting to be built';

  if (finished === 0) return `Your island, ${inFront}`;
  return `Your ${ordinal(number)} island, ${inFront}. ${finished} finished island${finished === 1 ? '' : 's'} on the horizon.`;
}

/** How many stars are in the sky over the islands: one per stone, up to `MAX_STARS`. */
export function stars(stone: number): number {
  return Math.max(0, Math.min(stone, MAX_STARS));
}
