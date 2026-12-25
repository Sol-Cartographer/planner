import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Block } from '../../src/core/types.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { LATER, OPENED_TODAY, QUICK, STRONG_DAY, URGENT, noteOf, openSession, runIds, settle, writeInNote } from './sessions.ts';

const block = (taskId: string, time: string): Block => ({ day: TODAY, time, minutes: 30, taskId });

describe('“Another”', () => {
  it('offers a task from outside the run, and does not count the switch as avoidance', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK, LATER] });
    await session.another();
    assert.equal(session.card?.task.id, 'later');
    assert.equal((await noteOf(store, 'quick')).deferrals, 0);
  });

  it('moves the card behind those still to come when nothing outside the run is left', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK] });
    await session.another();
    assert.deepEqual(runIds(session), ['urgent', 'quick']);
  });

  it('changes nothing when there is nothing to switch to', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    session.start();
    await session.another();
    assert.equal(session.getState().phase, 'running');
    assert.equal(session.getState().status, 'Nothing else is waiting');
  });

  it('never brings back a card that was finished', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK] });
    await session.alreadyDone();
    assert.equal(session.canSwitch, false);
    await session.another();
    assert.equal(session.card?.task.id, 'urgent');
  });

  it('is offered while it has a card to show, and not for one just passed over', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK], progress: { ...OPENED_TODAY, energy: 'low' } });
    assert.equal(session.canSwitch, true);
    await session.another();
    assert.equal(session.canSwitch, false);
  });
});

describe('choosing a card', () => {
  it('brings a later one to the front, and none of those it passes is taken for done', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK, LATER], progress: STRONG_DAY });
    assert.deepEqual(runIds(session), ['quick', 'urgent', 'later']);
    session.show(2);
    assert.deepEqual(runIds(session), ['later', 'quick', 'urgent']);
    assert.equal(session.getState().position, 0);
  });

  it('cannot bring back one already dealt with', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK, LATER], progress: STRONG_DAY });
    await session.alreadyDone();
    session.show(0);
    assert.equal(session.card?.task.id, 'urgent');
  });

  it('adds a put-away task to the end of today when it is asked for by name', async () => {
    const away = makeTask({ id: 'away', title: 'Away', reviewOn: '2026-12-20' });
    const { session, store } = await openSession({ tasks: [URGENT, away] });
    await session.bringToday(away);
    assert.deepEqual(runIds(session), ['urgent', 'away']);
    assert.equal((await noteOf(store, 'away')).reviewOn, null);
  });

  it('leaves one out that was finished on another device meanwhile', async () => {
    const away = makeTask({ id: 'away', title: 'Away', reviewOn: '2026-12-20' });
    const { session, store } = await openSession({ tasks: [URGENT, away] });
    await writeInNote(store, 'away', { done: TODAY });
    await session.bringToday(away);
    assert.deepEqual(runIds(session), ['urgent']);
  });

  it('adds it once, also when the run is built again meanwhile', async () => {
    const away = makeTask({ id: 'away', title: 'Away', due: TODAY, reviewOn: '2026-12-20' });
    const { session } = await openSession({ tasks: [QUICK, away] });
    await Promise.all([session.bringToday(away), session.bringToday(away), session.setEnergy('strong')]);
    assert.deepEqual(runIds(session).sort(), ['away', 'quick']);
  });

  it('takes in a task once what it waited for has arrived', async () => {
    const waiting = makeTask({ id: 'lease', title: 'Check the lease', waitingOn: 'Sam' });
    const { session } = await openSession({ tasks: [URGENT, waiting] });
    await session.gotIt(waiting);
    assert.deepEqual(runIds(session), ['urgent', 'lease']);
  });

  it('builds a waiting run again to the size of the energy chosen, and leaves one that is worked alone', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK, LATER] });
    await session.setEnergy('strong');
    assert.equal(session.getState().run.length, 3);
    session.start();
    await session.setEnergy('low');
    assert.equal(session.getState().run.length, 3);
    assert.equal(session.getState().progress.energy, 'low');
  });
});

describe('the task planned for now', () => {
  const planned = { tasks: [URGENT, QUICK, LATER], blocks: [block('later', '12:30')] };

  it('is offered when its time comes, and the card does not change by itself', async () => {
    const { session, clock } = await openSession(planned);
    const offered = () => session.plannedNow?.id;
    assert.equal(offered(), undefined);
    clock.advance(30 * 60);
    await session.beat();
    assert.equal(offered(), 'later');
    assert.deepEqual(runIds(session), ['quick', 'urgent']);

    session.start();
    assert.equal(offered(), undefined);
  });

  it('is not offered when it is on screen already', async () => {
    const { session } = await openSession({ ...planned, blocks: [block('later', '12:00')] });
    assert.equal(session.card?.task.id, 'later');
    assert.equal(session.plannedNow, null);
  });

  it('is not offered again once its card was kept for later', async () => {
    const { session } = await openSession({ ...planned, blocks: [block('later', '12:00')] });
    session.start();
    await session.didIt();
    await session.keep(null, '');
    assert.notEqual(session.card?.task.id, 'later');
    assert.equal(session.plannedNow, null);
  });

  it('is offered again when it was finished earlier that day and has time set aside for another go', async () => {
    const { session, clock } = await openSession({ tasks: [{ ...LATER, comesBack: 'every day' }] });
    await session.alreadyDone();
    await session.day.plan('later', { day: TODAY, time: '14:00', minutes: 15 });
    clock.advance(2 * 60 * 60);
    await session.beat();
    assert.equal(session.plannedNow?.id, 'later');
    session.bringUp();
    assert.equal(session.card?.task.id, 'later');
  });

  it('comes on screen with “Bring it up”, and no card is lost', async () => {
    const { session, clock } = await openSession(planned);
    clock.advance(30 * 60);
    await session.beat();
    session.bringUp();
    assert.deepEqual(runIds(session), ['later', 'quick', 'urgent']);
    assert.equal(session.getState().status, 'Planned for now');
  });

  it('moves up when it is still to come in the run', async () => {
    const { session, clock } = await openSession({ ...planned, blocks: [block('urgent', '12:30')] });
    clock.advance(30 * 60);
    await session.beat();
    session.bringUp();
    assert.deepEqual(runIds(session), ['urgent', 'quick']);
  });
});

it('choosing a later card while a timer runs leads back to that timer', async () => {
  const { session } = await openSession({ tasks: [URGENT, QUICK] });
  session.start();
  session.show(1);
  const { phase, position } = session.getState();
  assert.deepEqual([phase, position], ['running', 0]);
});

describe('showing the card of any task', () => {
  it('moves up one still to come, and puts in one from outside the run', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK, LATER] });
    session.showCard('urgent');
    assert.deepEqual(runIds(session), ['urgent', 'quick']);
    session.showCard('later');
    assert.deepEqual(runIds(session), ['later', 'urgent', 'quick']);
  });

  it('brings back one that was dealt with earlier today', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK] });
    session.start();
    await session.didIt();
    await session.keep(null, '');
    session.showCard('quick');
    assert.equal(session.card?.task.id, 'quick');
    assert.deepEqual(runIds(session), ['quick', 'quick', 'urgent']);
  });

  it('leads back to a running timer and never stops it', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK, LATER] });
    session.start();
    session.setMode('day');
    assert.deepEqual([session.canShowCard('quick'), session.canShowCard('later')], [true, false]);
    session.showCard('later');
    const { mode, phase } = session.getState();
    assert.deepEqual({ mode, phase, card: session.card?.task.id }, { mode: 'calm', phase: 'running', card: 'quick' });
  });

  it('leaves the day a task comes back on as it is', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, { ...LATER, reviewOn: '2026-12-20' }] });
    session.showCard('later');
    assert.equal(session.card?.task.id, 'later');
    assert.equal((await noteOf(store, 'later')).reviewOn, '2026-12-20');
  });

  it('changes nothing for a task that is finished or not known', async () => {
    const { session } = await openSession({ tasks: [URGENT, { ...LATER, done: TODAY }] });
    session.setMode('day');
    session.showCard('later');
    session.showCard('nobody');
    assert.equal(session.getState().mode, 'day');
    assert.deepEqual(runIds(session), ['urgent']);
  });
});

describe('Start on the Day', () => {
  it('brings the card up and starts its timer', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK, LATER] });
    session.setMode('day');
    session.startCard('later');
    const { mode, phase } = session.getState();
    assert.deepEqual({ mode, phase, card: session.card?.task.id }, { mode: 'calm', phase: 'running', card: 'later' });
    await settle();
    assert.equal((await store.loadTimer())?.task, 'later');
  });

  it('leads back to the timer that runs, whichever task is asked for', async () => {
    const { session, clock } = await openSession({ tasks: [URGENT, QUICK, LATER] });
    session.start();
    clock.advance(60);
    session.tick();
    session.startCard('quick');
    session.startCard('later');
    assert.deepEqual([session.card?.task.id, session.getState().timer?.left], ['quick', 240]);
  });

  it('starts nothing for a task that is not known', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    session.startCard('nobody');
    assert.equal(session.getState().phase, 'card');
  });
});
