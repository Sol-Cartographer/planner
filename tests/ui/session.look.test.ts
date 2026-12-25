import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_SETTINGS } from '../../src/settings.ts';
import { TODAY } from '../helpers.ts';
import { QUICK, URGENT, makeSession, runIds } from './sessions.ts';

const FIG = { ...DEFAULT_SETTINGS.look, theme: 'fig' };
const DAYLIGHT = { dark: false, theme: null };

describe('a look', () => {
  it('that is chosen is shown and saved', () => {
    const { session, plugin } = makeSession();
    session.setLook(FIG);
    assert.equal(session.getState().look, FIG);
    assert.equal(plugin.savedLook, FIG);
  });

  it('that is only tried, as while a colour is being picked, is shown and not saved', () => {
    const { session, plugin } = makeSession();
    session.tryLook(FIG);
    assert.equal(session.getState().look, FIG);
    assert.equal(plugin.savedLook, null);
  });
});

describe('the day plan', () => {
  const planned = { tasks: [URGENT, QUICK], blocks: [{ day: TODAY, time: '12:00', minutes: 30, taskId: 'urgent' }] };

  it('leads today’s run, but not once it is switched off', async () => {
    const { session } = makeSession(planned);
    await session.open();
    assert.deepEqual(runIds(session), ['urgent', 'quick']);

    const { session: without } = makeSession(planned);
    without.setLook({ ...FIG, parts: { ...FIG.parts, day: false } });
    await without.open();
    assert.deepEqual(runIds(without), ['quick', 'urgent']);
  });
});

describe('what is around Focus', () => {
  it('is said by the app, and dark where the app does not say', () => {
    assert.deepEqual(makeSession({ surroundings: DAYLIGHT }).session.surroundings, DAYLIGHT);
    assert.equal(makeSession().session.surroundings.dark, true);
  });

  it('can be shown as its other half for a pair, until the Look sheet closes', () => {
    const { session } = makeSession({ surroundings: DAYLIGHT });
    session.openSheet('look');
    session.showHalf(true);
    session.setLook({ ...FIG, darkTheme: 'onyx' });
    assert.equal(session.surroundings.dark, true);
    session.closeSheet();
    assert.equal(session.surroundings.dark, false);
  });

  it('has no other half to show when one theme is for always', () => {
    const { session } = makeSession({ surroundings: DAYLIGHT });
    session.setLook({ ...FIG, darkTheme: 'onyx' });
    session.showHalf(true);
    session.setLook(FIG);
    assert.equal(session.surroundings.dark, false);
  });
});
