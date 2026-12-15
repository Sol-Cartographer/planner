import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { newSavedTimer } from '../../src/core/timer.ts';
import { DEFAULT_PROGRESS } from '../../src/core/types.ts';
import type { Progress } from '../../src/core/types.ts';
import {
  appointmentLine,
  frontmatterToProgress,
  frontmatterToTimer,
  parseAppointments,
  parseTray,
  progressToFrontmatter,
  removeTrayLine,
  timerToFrontmatter,
  trayLine,
} from '../../src/store/vaultnotes.ts';
import { TODAY } from '../helpers.ts';

describe('the tray note', () => {
  it('writes a thought as one bullet, flattening line breaks', () => {
    assert.equal(trayLine('  renew the gym\nor cancel it  '), '- renew the gym or cancel it');
  });

  it('reads every bullet in order and ignores everything else', () => {
    const text = '# Tray\n\n- first\n* second\nnot a bullet\n-   third  \n- \n';
    assert.deepEqual(parseTray(text), ['first', 'second', 'third']);
  });

  it('removes only the first copy of a thought', () => {
    assert.equal(removeTrayLine('- a\n- b\n- a\n', 'a'), '- b\n- a\n');
  });

  it('leaves the text alone when the thought is not there', () => {
    assert.equal(removeTrayLine('- a\n', 'z'), '- a\n');
  });
});

describe('the appointments note', () => {
  const text = [
    '# Appointments',
    `- ${TODAY} 09:30 Team call`,
    `- ${TODAY} 9:05 Early thing`,
    '- 2026-12-16 10:00 Tomorrow',
    `- ${TODAY} lunchtime Vague`,
    '- just a remark',
  ].join('\n');

  it('reads today’s lines and pads the time', () => {
    assert.deepEqual(parseAppointments(text, TODAY), [
      { day: TODAY, time: '09:30', title: 'Team call' },
      { day: TODAY, time: '09:05', title: 'Early thing' },
    ]);
  });

  it('writes an appointment as a line it can read back', () => {
    const appointment = { day: TODAY, time: '14:30', title: 'Physio' };
    assert.equal(appointmentLine(appointment), `- ${TODAY} 14:30 Physio`);
    assert.deepEqual(parseAppointments(appointmentLine(appointment), TODAY), [appointment]);
  });

  it('is empty for a day with nothing written', () => {
    assert.deepEqual(parseAppointments(text, '2026-12-20'), []);
  });
});

describe('the island note', () => {
  const progress: Progress = {
    timber: 9,
    stone: 3,
    lastOpened: TODAY,
    energy: 'strong',
    energyDay: TODAY,
    comebackPaid: false,
  };

  it('survives a round trip', () => {
    assert.deepEqual(frontmatterToProgress(progressToFrontmatter(progress)), progress);
  });

  it('falls back to the defaults for a missing note', () => {
    assert.deepEqual(frontmatterToProgress(null), DEFAULT_PROGRESS);
  });

  it('repairs hand-edited values instead of failing', () => {
    const repaired = frontmatterToProgress({ timber: -4, stone: 'lots', energy: 'heroic', 'last-opened': 'yesterday' });
    assert.deepEqual(repaired, DEFAULT_PROGRESS);
  });
});

describe('the timer note', () => {
  const start = new Date(`${TODAY}T12:00:00`);
  const timer = newSavedTimer('Reply to the landlord', 'start', start, 300, { timber: 1, stone: 1, reason: 'For facing it' });
  const unpaid = newSavedTimer('Reply to the landlord', 'keep-going', start, 1500, null);

  it('survives a round trip, with the reward it may pay', () => {
    assert.deepEqual(frontmatterToTimer(timerToFrontmatter(timer)), timer);
  });

  it('survives a round trip when the start earns nothing', () => {
    assert.deepEqual(frontmatterToTimer(timerToFrontmatter(unpaid)), unpaid);
  });

  it('writes plain properties a person can read, the two instants among them', () => {
    assert.deepEqual(timerToFrontmatter(timer), {
      session: timer.session,
      task: 'Reply to the landlord',
      kind: 'start',
      started: start.toISOString(),
      ends: new Date(start.getTime() + 300_000).toISOString(),
      seconds: 300,
      'reward-timber': 1,
      'reward-stone': 1,
      'reward-reason': 'For facing it',
    });
  });

  it('writes every key each time, so an unpaid timer saved over a paid one leaves no reward behind', () => {
    const merged = { ...timerToFrontmatter(timer), ...timerToFrontmatter(unpaid) };
    assert.equal(frontmatterToTimer(merged)?.reward, null);
  });

  it('reads an instant that the YAML parser has already turned into a date', () => {
    const fields = { ...timerToFrontmatter(timer), started: new Date(timer.startedAt), ends: new Date(timer.endsAt) };
    assert.deepEqual(frontmatterToTimer(fields), timer);
  });

  it('is no timer when the note is missing', () => {
    assert.equal(frontmatterToTimer(null), null);
  });

  it('is no timer when a field it cannot do without is missing or unreadable, never a guessed one', () => {
    const whole = timerToFrontmatter(timer);
    for (const key of ['session', 'task', 'kind', 'started', 'ends', 'seconds']) {
      assert.equal(frontmatterToTimer({ ...whole, [key]: null }), null, `without ${key}`);
    }
    assert.equal(frontmatterToTimer({ ...whole, kind: 'sprint' }), null);
    assert.equal(frontmatterToTimer({ ...whole, ends: 'soon' }), null);
  });
});
