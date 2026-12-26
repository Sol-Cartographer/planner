import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { newSavedTimer } from '../../src/core/timer.ts';
import { DEFAULT_PROGRESS } from '../../src/core/types.ts';
import type { Appointment, Progress } from '../../src/core/types.ts';
import {
  appointmentLine,
  frontmatterToProgress,
  frontmatterToTimer,
  parseAppointments,
  parseTray,
  progressToFrontmatter,
  removeAppointmentLine,
  removeTrayLine,
  timerToFrontmatter,
  withLinesAtEnd,
} from '../../src/store/vaultnotes.ts';
import { TODAY } from '../helpers.ts';

describe('the tray note', () => {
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

describe('adding lines at the end of a note', () => {
  it('starts a new note, and ends every line', () => {
    assert.equal(withLinesAtEnd('', ['- a', '- b']), '- a\n- b\n');
  });

  it('puts them on lines of their own, whether or not the last line was ended', () => {
    assert.equal(withLinesAtEnd('- a\n', ['- b']), '- a\n- b\n');
    assert.equal(withLinesAtEnd('- a', ['- b']), '- a\n- b\n');
  });

  it('changes nothing when there is nothing to add', () => {
    assert.equal(withLinesAtEnd('- a', []), '- a');
    assert.equal(withLinesAtEnd('', []), '');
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

  /** The one appointment today that this line is read as. */
  const read = (line: string) => parseAppointments(line, TODAY, TODAY)[0];

  it('reads today’s lines and pads the time', () => {
    assert.deepEqual(parseAppointments(text, TODAY, TODAY), [
      { day: TODAY, time: '09:30', title: 'Team call', minutes: null },
      { day: TODAY, time: '09:05', title: 'Early thing', minutes: null },
    ]);
  });

  it('reads a span of days, the first and the last included', () => {
    const titles = (from: string, to: string) => parseAppointments(text, from, to).map((appointment) => appointment.title);
    assert.deepEqual(titles(TODAY, '2026-12-16'), ['Team call', 'Early thing', 'Tomorrow']);
    assert.deepEqual(titles('2026-12-01', '2027-01-31'), ['Team call', 'Early thing', 'Tomorrow']);
    assert.deepEqual(titles('2026-12-16', TODAY), []);
  });

  it('writes an appointment as a line it can read back', () => {
    const appointment = { day: TODAY, time: '14:30', title: 'Physio', minutes: null };
    assert.equal(appointmentLine(appointment), `- ${TODAY} 14:30 Physio`);
    assert.deepEqual(read(appointmentLine(appointment)), appointment);
  });

  it('writes the end as well when it is known how long it lasts', () => {
    const appointment = { day: TODAY, time: '09:30', title: 'Team call', minutes: 45 };
    assert.equal(appointmentLine(appointment), `- ${TODAY} 09:30-10:15 Team call`);
    assert.deepEqual(read(appointmentLine(appointment)), appointment);
  });

  it('reads an end written with either dash, and with spaces or without', () => {
    for (const clock of ['09:30-10:15', '09:30–10:15', '09:30 - 10:15', '9:30 – 10:15', '09:30  -10:15', '09:30-  10:15']) {
      assert.deepEqual(read(`  *  ${TODAY}   ${clock}   Team call  `), { day: TODAY, time: '09:30', title: 'Team call', minutes: 45 }, clock);
    }
  });

  it('reads the rest of a line whose end is not after its start, or is no time of day', () => {
    for (const clock of ['09:30-09:30', '09:30-08:15', '09:30-25:00', '09:30-10:75']) {
      assert.deepEqual(read(`- ${TODAY} ${clock} Team call`), { day: TODAY, time: '09:30', title: 'Team call', minutes: null }, clock);
    }
  });

  it('takes a dash that no time follows for part of the title, as it always has', () => {
    assert.deepEqual(read(`- ${TODAY} 09:30 - Team call`), { day: TODAY, time: '09:30', title: '- Team call', minutes: null });
  });

  it('writes and reads an end at midnight, and never one after it', () => {
    assert.equal(appointmentLine({ day: TODAY, time: '23:00', title: 'Night train', minutes: 60 }), `- ${TODAY} 23:00-24:00 Night train`);
    assert.equal(appointmentLine({ day: TODAY, time: '23:00', title: 'Night train', minutes: 480 }), `- ${TODAY} 23:00-24:00 Night train`);
    assert.equal(read(`- ${TODAY} 23:00-24:00 Night train`)?.minutes, 60);
    assert.equal(read(`- ${TODAY} 24:00 Night train`), undefined);
  });

  it('reads a day written without its zeros as the day it is', () => {
    assert.deepEqual(parseAppointments('- 2027-1-5 09:30-10:00 Dentist', '2027-01-05', '2027-01-05'), [
      { day: '2027-01-05', time: '09:30', title: 'Dentist', minutes: 30 },
    ]);
  });

  it('is empty for a day with nothing written', () => {
    assert.deepEqual(parseAppointments(text, '2026-12-20', '2026-12-20'), []);
  });

  describe('taking one out', () => {
    const call: Appointment = { day: TODAY, time: '09:30', title: 'Team call', minutes: null };

    it('removes its line and leaves everything else as it was', () => {
      assert.equal(removeAppointmentLine(text, call), text.replace(`- ${TODAY} 09:30 Team call\n`, ''));
    });

    it('removes only the first of two that are the same', () => {
      const twice = `- ${TODAY} 09:30 Team call\nBring the slides.\n- ${TODAY} 09:30 Team call\n`;
      assert.equal(removeAppointmentLine(twice, call), `Bring the slides.\n- ${TODAY} 09:30 Team call\n`);
    });

    it('finds a line written by hand by what it says, however it is spaced', () => {
      const long = { ...call, minutes: 45 };
      assert.equal(removeAppointmentLine(`a\n *  ${TODAY}  9:30 – 10:15  Team   call \nb`, long), 'a\nb');
      assert.equal(removeAppointmentLine(`a\n- ${TODAY} 09:30 Team call\nb`, { ...call, title: ' Team  call' }), 'a\nb');
    });

    it('removes nothing that differs in its day, its time, its length or its title', () => {
      const others = [{ day: '2026-12-16' }, { time: '09:35' }, { minutes: 30 }, { title: 'Team' }];
      for (const other of others) assert.equal(removeAppointmentLine(text, { ...call, ...other }), text, JSON.stringify(other));
    });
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
    keepGoing: 14,
    keepGoingInARow: -1,
  };

  it('survives a round trip', () => {
    assert.deepEqual(frontmatterToProgress(progressToFrontmatter(progress)), progress);
  });

  it('falls back to the defaults for a missing note', () => {
    assert.deepEqual(frontmatterToProgress({}), DEFAULT_PROGRESS);
  });

  it('counts a number that was saved as text, so that nothing earned is lost', () => {
    const { timber, stone } = frontmatterToProgress({ timber: '41', stone: ' 3 ' });
    assert.deepEqual([timber, stone], [41, 3]);
  });

  it('repairs hand-edited values instead of failing', () => {
    const typed = { timber: -4, stone: 'lots', energy: 'heroic', 'last-opened': 'yesterday', 'keep-going': 0, 'keep-going-in-a-row': 'two' };
    assert.deepEqual(frontmatterToProgress(typed), DEFAULT_PROGRESS);
  });

  it('takes a length that was typed by hand', () => {
    for (const typed of [20, '20', 19.6]) assert.equal(frontmatterToProgress({ 'keep-going': typed }).keepGoing, 20);
  });
});

describe('the timer note', () => {
  const start = new Date(`${TODAY}T12:00:00`);
  const timer = newSavedTimer('Reply to the landlord', 'start', start, 300, { timber: 1, stone: 1, reason: 'For facing it' }, 'Read it once.');
  const unpaid = newSavedTimer('Reply to the landlord', 'keep-going', start, 1500, null);

  it('survives a round trip, with its step and the reward it may pay', () => {
    assert.deepEqual(frontmatterToTimer(timerToFrontmatter(timer)), timer);
  });

  it('survives a round trip when the start earns nothing', () => {
    assert.deepEqual(frontmatterToTimer(timerToFrontmatter(unpaid)), unpaid);
  });

  it('writes plain properties a person can read, the two instants among them', () => {
    assert.deepEqual(timerToFrontmatter(timer), {
      session: timer.session,
      task: 'Reply to the landlord',
      step: 'Read it once.',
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

  it('is a timer without a step when an older version wrote it', () => {
    const { step, ...older } = timerToFrontmatter(timer);
    assert.deepEqual(frontmatterToTimer(older), { ...timer, step: null });
  });

  it('is no timer when the note is missing', () => {
    assert.equal(frontmatterToTimer({}), null);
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
