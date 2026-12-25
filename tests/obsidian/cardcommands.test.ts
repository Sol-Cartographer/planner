import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CARD_COMMANDS } from '../../src/obsidian/cardcommands.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { LATER, QUICK, URGENT, openSession, settle } from '../ui/sessions.ts';

const offered = (session: FocusSession) => CARD_COMMANDS.filter(({ can }) => can(session)).map(({ id }) => id);

async function press(session: FocusSession, id: string): Promise<void> {
  await CARD_COMMANDS.find((command) => command.id === id)?.run(session, session.getState().phase === 'running');
  await settle();
}

describe('the commands of the card', () => {
  it('are those whose key is on screen', async () => {
    const { session, clock } = await openSession({ tasks: [URGENT, QUICK, LATER] });
    assert.deepEqual(offered(session), ['start', 'already-done', 'not-today', 'stuck', 'another', 'break-up']);
    await press(session, 'start');
    assert.deepEqual(offered(session), ['start', 'stuck', 'another', 'break-up']);
    clock.advance(60);
    await press(session, 'start');
    assert.equal(session.getState().phase, 'won');
    assert.deepEqual(offered(session), []);
  });

  it('are none without a card, and leave out Another when there is no other', async () => {
    assert.deepEqual(offered((await openSession()).session), []);
    assert.deepEqual(offered((await openSession({ tasks: [URGENT] })).session), ['start', 'already-done', 'not-today', 'stuck', 'break-up']);
  });

  it('have a way to what was finished today, as soon as there is something', async () => {
    const { session } = await openSession({ tasks: [QUICK] });
    await press(session, 'already-done');
    assert.deepEqual(offered(session), ['done-today']);
    await press(session, 'done-today');
    assert.equal(session.getState().sheet, 'done');
  });

  it('do what their keys do', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK, LATER] });
    const card = () => session.card?.task.id;
    assert.equal(card(), 'quick');
    await press(session, 'another');
    assert.equal(card(), 'later');
    await press(session, 'not-today');
    assert.equal(card(), 'urgent');
    await press(session, 'break-up');
    assert.deepEqual([session.getState().sheet, session.getState().subject], ['minis', 'urgent']);
    await press(session, 'stuck');
    assert.equal(session.getState().sheet, 'stuck');
    await press(session, 'already-done');
    assert.equal(card(), undefined);
  });
});
