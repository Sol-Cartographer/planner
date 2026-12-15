import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  ASKED_ELAPSED_LIMIT_MINUTES,
  KEEP_GOING_MINUTES,
  KEEP_GOING_SECONDS,
  STALE_TIMER_MS,
  askedLine,
  newSavedTimer,
  secondsLeft,
  timerStanding,
} from '../../src/core/timer.ts';
import { TODAY } from '../helpers.ts';

const NOON = new Date(`${TODAY}T12:00:00`);
const FIVE_MINUTES = 300;

const after = (seconds: number, from: Date = NOON) => new Date(from.getTime() + seconds * 1000);
const minutes = (count: number) => count * 60;

/** A five-minute timer started at noon. */
const timer = newSavedTimer('landlord', 'start', NOON, FIVE_MINUTES, { timber: 1, stone: 0, reason: 'For starting' });

describe('newSavedTimer', () => {
  it('records the real start and end as instants, with the length and what the timer may pay', () => {
    assert.equal(timer.task, 'landlord');
    assert.equal(timer.kind, 'start');
    assert.equal(timer.startedAt, NOON.toISOString());
    assert.equal(timer.endsAt, after(FIVE_MINUTES).toISOString());
    assert.equal(timer.seconds, FIVE_MINUTES);
    assert.deepEqual(timer.reward, { timber: 1, stone: 0, reason: 'For starting' });
  });

  it('gives every timer a session id of its own', () => {
    const later = newSavedTimer('landlord', 'start', after(1), FIVE_MINUTES, null);
    const otherTask = newSavedTimer('invoice', 'start', NOON, FIVE_MINUTES, null);
    const otherKind = newSavedTimer('landlord', 'keep-going', NOON, KEEP_GOING_SECONDS, null);
    const ids = new Set([timer.session, later.session, otherTask.session, otherKind.session]);
    assert.equal(ids.size, 4);
  });
});

describe('Keep going', () => {
  it('is twenty-five minutes', () => {
    assert.equal(KEEP_GOING_MINUTES, 25);
    assert.equal(KEEP_GOING_SECONDS, 1500);
  });
});

describe('secondsLeft', () => {
  it('is the whole length at the start', () => {
    assert.equal(secondsLeft(timer, NOON), FIVE_MINUTES);
  });

  it('goes by real time, however long nothing ticked', () => {
    assert.equal(secondsLeft(timer, after(minutes(2))), 180);
  });

  it('shows a started second as a whole one, so the last second reads 1', () => {
    assert.equal(secondsLeft(timer, after(FIVE_MINUTES - 0.4)), 1);
  });

  it('never goes below zero', () => {
    assert.equal(secondsLeft(timer, after(FIVE_MINUTES)), 0);
    assert.equal(secondsLeft(timer, after(minutes(60))), 0);
  });
});

describe('timerStanding', () => {
  it('is running until the end', () => {
    assert.equal(timerStanding(timer, NOON), 'running');
    assert.equal(timerStanding(timer, after(FIVE_MINUTES - 1)), 'running');
  });

  it('has ended at the end and for the length of the grace after it', () => {
    assert.equal(timerStanding(timer, after(FIVE_MINUTES)), 'ended');
    assert.equal(timerStanding(timer, new Date(after(FIVE_MINUTES).getTime() + STALE_TIMER_MS)), 'ended');
  });

  it('was unattended once the grace has passed', () => {
    assert.equal(timerStanding(timer, new Date(after(FIVE_MINUTES).getTime() + STALE_TIMER_MS + 1)), 'unattended');
    assert.equal(timerStanding(timer, after(minutes(180))), 'unattended');
  });
});

describe('askedLine', () => {
  it('says how many minutes ago the start was', () => {
    assert.equal(askedLine(timer, after(minutes(32))), 'You started this 32 minutes ago.');
  });

  it('counts whole minutes that have passed', () => {
    assert.equal(askedLine(timer, after(minutes(32) + 59)), 'You started this 32 minutes ago.');
  });

  it('still gives the minutes just under the limit', () => {
    assert.equal(askedLine(timer, after(minutes(ASKED_ELAPSED_LIMIT_MINUTES) - 1)), 'You started this 89 minutes ago.');
  });

  it('says only “earlier” from ninety minutes on', () => {
    assert.equal(ASKED_ELAPSED_LIMIT_MINUTES, 90);
    assert.equal(askedLine(timer, after(minutes(ASKED_ELAPSED_LIMIT_MINUTES))), 'You started this earlier.');
    assert.equal(askedLine(timer, after(minutes(300))), 'You started this earlier.');
  });

  it('says only “earlier” on another day, however few minutes it has been', () => {
    const lateEvening = new Date(`${TODAY}T23:40:00`);
    const overnight = newSavedTimer('landlord', 'start', lateEvening, FIVE_MINUTES, null);
    assert.equal(askedLine(overnight, after(minutes(30), lateEvening)), 'You started this earlier.');
  });

  it('does not write “1 minutes”', () => {
    assert.equal(askedLine(timer, after(minutes(1))), 'You started this a minute ago.');
  });

  it('says “earlier” when the clock has gone backwards, never a negative number', () => {
    assert.equal(askedLine(timer, after(-minutes(5))), 'You started this earlier.');
  });
});
