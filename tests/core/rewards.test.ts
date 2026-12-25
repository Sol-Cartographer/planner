import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  COMEBACK_AFTER_DAYS,
  COMEBACK_REWARD,
  applyReward,
  openDay,
  payComeback,
  payWin,
  rewardForFinish,
  rewardForKeepingGoing,
  rewardForStart,
  setEnergy,
} from '../../src/core/rewards.ts';
import { startTask } from '../../src/core/tasks.ts';
import { DEFAULT_PROGRESS } from '../../src/core/types.ts';
import type { Progress } from '../../src/core/types.ts';
import { TODAY, makeTask } from '../helpers.ts';

const YESTERDAY = '2026-12-14';
const TWO_DAYS_AGO = '2026-12-13';

function makeProgress(overrides: Partial<Progress> = {}): Progress {
  return Object.freeze({ ...DEFAULT_PROGRESS, ...overrides });
}

describe('rewardForStart', () => {
  it('pays one timber for starting', () => {
    assert.deepEqual(rewardForStart(makeTask(), TODAY), {
      timber: 1,
      stone: 0,
      reason: 'For starting',
    });
  });

  it('also pays a stone for the first start on a dreaded task', () => {
    assert.deepEqual(rewardForStart(makeTask({ flaggedDread: true }), TODAY), {
      timber: 1,
      stone: 1,
      reason: 'For facing it',
    });
    assert.deepEqual(rewardForStart(makeTask({ deferrals: 2 }), TODAY), {
      timber: 1,
      stone: 1,
      reason: 'For facing it',
    });
  });

  it('pays no stone for a dreaded task that was started on an earlier day', () => {
    const task = makeTask({ flaggedDread: true, starts: 1, lastStarted: YESTERDAY });
    assert.deepEqual(rewardForStart(task, TODAY), { timber: 1, stone: 0, reason: 'For starting' });
  });

  it('pays nothing for a second start on the same day', () => {
    const task = makeTask();
    assert.notEqual(rewardForStart(task, TODAY), null);
    assert.equal(rewardForStart(startTask(task, TODAY), TODAY), null);
  });

  it('pays again on the next day', () => {
    const startedYesterday = startTask(makeTask(), YESTERDAY);
    assert.notEqual(rewardForStart(startedYesterday, TODAY), null);
  });
});

describe('rewardForKeepingGoing', () => {
  it('pays what an ordinary start pays, under its own reason', () => {
    const forStart = rewardForStart(makeTask(), TODAY);
    assert.deepEqual(rewardForKeepingGoing(), { timber: 1, stone: 0, reason: 'For keeping going' });
    assert.equal(rewardForKeepingGoing().timber, forStart?.timber);
  });

  it('pays on a day whose start was already rewarded, where another start would pay nothing', () => {
    const startedToday = startTask(makeTask(), TODAY);
    assert.equal(rewardForStart(startedToday, TODAY), null);
    assert.equal(rewardForKeepingGoing().timber, 1);
  });

  it('hands out a new reward each time, so changing one cannot change the next', () => {
    assert.notEqual(rewardForKeepingGoing(), rewardForKeepingGoing());
  });
});

describe('rewardForFinish', () => {
  it('pays two timber for finishing', () => {
    assert.deepEqual(rewardForFinish(makeTask(), TODAY), { timber: 2, stone: 0, reason: 'For finishing' });
  });

  it('also pays a stone for a dreaded task, started before or not', () => {
    assert.deepEqual(rewardForFinish(makeTask({ flaggedDread: true, starts: 4 }), TODAY), {
      timber: 2,
      stone: 1,
      reason: 'For finishing',
    });
  });

  it('pays nothing for a task that was finished earlier that day, and pays again the next day', () => {
    const doneEarlier = makeTask({ comesBack: 'every day', lastDone: `${TODAY}T08:14:00` });
    assert.equal(rewardForFinish(doneEarlier, TODAY), null);
    assert.notEqual(rewardForFinish({ ...doneEarlier, lastDone: `${YESTERDAY}T08:14:00` }, TODAY), null);
  });
});

describe('applyReward', () => {
  it('adds the reward to what the user has', () => {
    const progress = makeProgress({ timber: 5, stone: 1 });
    const after = applyReward(progress, { timber: 2, stone: 1, reason: 'For finishing' });
    assert.deepEqual(after, { ...progress, timber: 7, stone: 2 });
  });

  it('leaves the given progress as it was', () => {
    const progress = makeProgress({ timber: 5 });
    applyReward(progress, COMEBACK_REWARD);
    assert.equal(progress.timber, 5);
  });
});

describe('openDay', () => {
  it('starts the very first day at normal energy with nothing owed', () => {
    const { progress, returning } = openDay(makeProgress(), TODAY);
    assert.equal(returning, false);
    assert.deepEqual(progress, {
      ...DEFAULT_PROGRESS,
      lastOpened: TODAY,
      energy: 'normal',
      energyDay: TODAY,
      comebackPaid: true,
    });
  });

  it('is not a return after a single day', () => {
    const before = makeProgress({ lastOpened: YESTERDAY, energy: 'strong', energyDay: YESTERDAY });
    const { progress, returning } = openDay(before, TODAY);
    assert.equal(returning, false);
    assert.equal(progress.energy, 'normal');
    assert.equal(progress.comebackPaid, true);
  });

  it('is a return after a gap of two days, which lowers the energy and owes the reward', () => {
    assert.equal(COMEBACK_AFTER_DAYS, 2);
    const before = makeProgress({
      lastOpened: TWO_DAYS_AGO,
      energy: 'strong',
      energyDay: TWO_DAYS_AGO,
    });
    const { progress, returning } = openDay(before, TODAY);
    assert.equal(returning, true);
    assert.deepEqual(progress, {
      ...before,
      lastOpened: TODAY,
      energy: 'low',
      energyDay: TODAY,
      comebackPaid: false,
    });
  });

  it('changes nothing when opened again on the same day', () => {
    const first = openDay(makeProgress({ lastOpened: '2026-12-01' }), TODAY).progress;
    const chosen = setEnergy(first, 'strong', TODAY);
    const second = openDay(chosen, TODAY);
    assert.equal(second.returning, false);
    assert.deepEqual(second.progress, chosen);
  });

  it('does not owe the reward again after it was paid on the day of return', () => {
    const returned = openDay(makeProgress({ lastOpened: '2026-12-01' }), TODAY).progress;
    const paid = payComeback(returned).progress;
    assert.equal(openDay(paid, TODAY).progress.comebackPaid, true);
  });

  it('does not treat a last opening in the future as a return', () => {
    const { returning } = openDay(makeProgress({ lastOpened: '2026-12-20' }), TODAY);
    assert.equal(returning, false);
  });
});

describe('payComeback', () => {
  it('pays the comeback reward once', () => {
    const owed = makeProgress({ timber: 3, comebackPaid: false });
    const first = payComeback(owed);
    assert.deepEqual(first.reward, COMEBACK_REWARD);
    assert.deepEqual(first.progress, { ...owed, timber: 5, comebackPaid: true });

    const second = payComeback(first.progress);
    assert.equal(second.reward, null);
    assert.deepEqual(second.progress, first.progress);
  });

  it('pays nothing when nothing is owed', () => {
    const progress = makeProgress({ timber: 3 });
    assert.deepEqual(payComeback(progress), { progress, reward: null });
  });
});

describe('payWin', () => {
  const forStart = { timber: 1, stone: 1, reason: 'For facing it' };

  it('pays the start and the comeback together, and says both', () => {
    const { progress, reward } = payWin(makeProgress({ timber: 3, comebackPaid: false }), forStart);
    assert.deepEqual(reward, { timber: 3, stone: 1, reason: 'For facing it · For coming back' });
    assert.deepEqual(progress, makeProgress({ timber: 6, stone: 1, comebackPaid: true }));
  });

  it('pays either one alone', () => {
    assert.deepEqual(payWin(makeProgress(), forStart).reward, forStart);
    assert.deepEqual(payWin(makeProgress({ comebackPaid: false }), null).reward, COMEBACK_REWARD);
  });

  it('pays nothing when neither is owed', () => {
    const progress = makeProgress({ timber: 3 });
    assert.deepEqual(payWin(progress, null), { progress, reward: null });
  });
});

describe('setEnergy', () => {
  it('records the energy for today', () => {
    const progress = makeProgress({ lastOpened: TODAY, energyDay: YESTERDAY });
    assert.deepEqual(setEnergy(progress, 'low', TODAY), {
      ...progress,
      energy: 'low',
      energyDay: TODAY,
    });
  });
});
