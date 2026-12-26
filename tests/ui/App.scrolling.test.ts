import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Task } from '../../src/core/types.ts';
import { drawFocus } from './drawn.ts';
import { PACKING, QUICK, URGENT, edit, openSession, renameNote, settle } from './sessions.ts';

type Opened = Awaited<ReturnType<typeof openSession>>;
type Act = (opened: Opened) => unknown;
/** What there is, and what was done first. */
interface Before {
  tasks?: Task[];
  first?: Act;
}

const PART_WAY = 120;

/** Where the page is after `act`, when it was part-way down by then. */
async function scrolledAfter(act: Act, { tasks = [PACKING, URGENT], first = () => undefined }: Before = {}): Promise<number> {
  const opened = await openSession({ tasks });
  const page = (await drawFocus(opened.session)).page().querySelector('.focus__scroll')!;
  await first(opened);
  await settle();
  page.scrollTop = PART_WAY;
  await act(opened);
  await settle();
  return page.scrollTop;
}

const start: Act = ({ session }) => session.start();
const finish: Act = ({ session }) => session.alreadyDone();
const win: Act = async ({ session }) => {
  session.start();
  await session.didIt();
};
const comeBackLate: Act = ({ session, clock }) => {
  clock.advance(60 * 60);
  session.tick();
};

describe('the home screen is seen from its head', () => {
  const comesUp: [string, Act, Before?][] = [
    ['the next card comes up', finish],
    ['another card is chosen', ({ session }) => session.show(1)],
    ['the last card is taken back', ({ session }) => session.takeBack(), { first: finish }],
    ['the first thought becomes a card', ({ session }) => session.capture('Call mum'), { tasks: [] }],
    ['the run is over', finish, { tasks: [QUICK] }],
    ['a card is won', ({ session }) => session.didIt(), { first: start }],
    ['the card is there again, to keep going', ({ session }) => session.keepGoing(), { first: win }],
    ['“Did you get to it?” is asked', comeBackLate, { first: start }],
  ];
  for (const [when, act, before] of comesUp) {
    it(`when ${when}`, async () => assert.equal(await scrolledAfter(act, before), 0));
  }
});

describe('the page stays where it is', () => {
  const goesOn: [string, Act, Before?][] = [
    ['at Start', start],
    ['when “I’m stuck” makes the step smaller', ({ session }) => session.stuck('tooBig'), { first: start }],
    ['at a tick', ({ session }) => session.minis.tick('packing', 1, true)],
    ['when a thought is caught', ({ session }) => session.capture('Call mum')],
    ['when the card is edited', ({ session }) => edit(session, PACKING, { title: 'Pack both bags' })],
    [
      'when its note is renamed',
      async ({ session, store }) => {
        await renameNote(store, 'packing', 'Luggage');
        await session.noteRenamed('packing', 'Luggage');
      },
    ],
  ];
  for (const [when, act, before] of goesOn) {
    it(when, async () => assert.equal(await scrolledAfter(act, before), PART_WAY));
  }

  for (const mode of ['day', 'full'] as const) {
    it(`on the ${mode} screen, whatever becomes of the card`, async () => {
      const first: Act = ({ session }) => session.setMode(mode);
      assert.equal(await scrolledAfter(finish, { first }), PART_WAY);
    });
  }
});

describe('a tap on the page after another card has come up', () => {
  const taps: [string, { from: number; after: number; detail: number }, boolean][] = [
    ['does nothing at first, because it was meant for what lay there before the page moved', { from: PART_WAY, after: 999, detail: 1 }, false],
    ['counts after a second', { from: PART_WAY, after: 1000, detail: 1 }, true],
    ['counts at once when the page was at its top before', { from: 0, after: 0, detail: 1 }, true],
    ['counts at once when it is the keyboard that presses, which goes with its key', { from: PART_WAY, after: 0, detail: 0 }, true],
  ];
  for (const [what, { from, after, detail }, counts] of taps) {
    it(what, async ({ mock }) => {
      const opened = await openSession({ tasks: [PACKING, URGENT] });
      const page = (await drawFocus(opened.session)).page().querySelector('.focus__scroll')!;
      let now = 5000;
      mock.method(performance, 'now', () => now);
      page.scrollTop = from;
      await finish(opened);
      await settle();
      now += after;
      assert.equal(page.dispatchEvent(Object.assign(new Event('click', { cancelable: true }), { detail })), counts);
    });
  }
});
