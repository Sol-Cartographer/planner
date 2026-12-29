import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { settingsFrom } from '../../src/app/appsettings.ts';
import type { PhoneCall } from '../../src/app/phone.ts';
import { MemoryFiles } from '../../src/store/memoryfiles.ts';
import { newNote } from '../../src/store/tasknote.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { settle } from '../ui/sessions.ts';
import { openApp, outOfReach } from './apps.ts';

const TAX = { 'tasks/Tax.md': newNote(makeTask({ id: 'Tax', title: 'Tax' })) };
const PLANNED = { ...TAX, 'plan.md': `- ${TODAY} 14:00-14:45 [[Tax]]\n` };
const MEETING = { day: TODAY, time: '16:00', title: 'Meeting', minutes: 30 };

describe('a phone that does not say what was saved or allowed', () => {
  const saysNothing = (name: PhoneCall) => {
    if (/^settings\.load$|\.allowed$|^folder\.current$/.test(name)) throw new Error('No answer.');
  };

  it('opens the planner all the same, and keeps its pings', async () => {
    const { phone, state } = await openApp({ notes: PLANNED, prepare: (one) => (one.before = saysNothing) });
    const today = phone.pings.filter(({ day }) => day === TODAY);
    assert.deepEqual([state().run.length, today.map(({ time }) => time)], [1, ['14:00', '17:30']]);
  });

  it('counts as saying what it said before', async () => {
    const { app, phone } = await openApp({ prepare: (one) => (one.pingsAllowed = 'no') });
    phone.before = saysNothing;
    await app.askPhone();
    assert.equal(app.phoneSays.pings, 'no');
  });
});

it('the phone is asked once at a start where the notes are, and again whenever the person is back', async () => {
  const { phone } = await openApp({ notes: TAX });
  const times = () => phone.asked.filter((name) => name === 'folder.current').length;
  assert.equal(times(), 1);
  phone.leave();
  phone.comeBack();
  await settle();
  assert.equal(times(), 2);
});

describe('the settings', () => {
  it('are saved on the phone at once', async () => {
    const { app, phone } = await openApp();
    app.setTime('dayStart', '07:30');
    await settle();
    assert.equal(settingsFrom(phone.settings).dayStart, '07:30');
  });

  for (const [which, time, why] of [
    ['hardStop', '', 'is none'],
    ['hardStop', '25:00', 'is none'],
    ['hardStop', '08:00', 'leaves no day'],
    ['hardStop', '07:00', 'ends the day before it begins'],
    ['dailyWordAt', '', 'is none'],
  ] as const) {
    it(`keep every time when “${time}” ${why}: ${which}`, async () => {
      const { app } = await openApp({ settings: { dayStart: '08:00', hardStop: '16:00' } });
      const before = app.settings;
      assert.equal(app.setTime(which, time), false);
      assert.equal(app.settings, before);
    });
  }

  it('keep the look that was chosen on the screen', async () => {
    const { app, phone } = await openApp();
    app.session.setLook({ ...app.settings.look, theme: 'paper' });
    await settle();
    assert.equal(settingsFrom(phone.settings).look.theme, 'paper');
  });
});

describe('a half typed thought', () => {
  async function openHalfTyped() {
    const opened = await openApp({ notes: TAX });
    opened.app.session.setDraft('Call mu');
    await settle();
    return opened;
  }

  it('is there again after the phone has ended the app', async () => {
    const { phone } = await openHalfTyped();
    const { settings } = phone;
    const later = await openApp({ prepare: (next) => (next.settings = settings) });
    assert.equal(later.state().draft, 'Call mu');
  });

  it('is kept apart from the text under “Empty your head”, which is there again as well', async () => {
    const { app, phone } = await openHalfTyped();
    app.session.typeInHeap('Rent\nMum');
    await settle();
    const { settings } = phone;
    const { state } = await openApp({ prepare: (next) => (next.settings = settings) });
    assert.deepEqual([state().draft, state().heap.text], ['Call mu', 'Rent\nMum']);
  });

  it('stays when another folder is chosen, because it is in none', async () => {
    const { app, phone, state } = await openHalfTyped();
    phone.folderToPick = { name: 'Focus', files: new MemoryFiles() };
    await app.changeFolder('folder.pick');
    assert.equal(state().draft, 'Call mu');
  });

  it('is kept without anything being drawn, because the field would get its old words back', async () => {
    const { app } = await openApp();
    let drawings = 0;
    app.draw = () => (drawings += 1);
    app.session.setDraft('C');
    assert.equal(drawings, 0);
  });
});

describe('the question about pings', () => {
  const askable = (notes: Record<string, string>) =>
    openApp({ notes, settings: { dailyWord: true }, prepare: (phone) => (phone.pingsAllowed = 'notAsked') });

  for (const [what, notes, isAsked] of [
    ['comes with the first card, so that the first timer rings', TAX, true],
    ['comes with an appointment, also when there is no card', { 'appointments.md': `- ${TODAY} 16:00 Meeting\n` }, true],
    ['stays away while there is nothing to ring for', {}, false],
  ] as const) {
    it(what, async () => {
      assert.equal((await askable(notes)).app.asksAboutPings, isAsked);
    });
  }

  it('never comes while a timer runs', async () => {
    const { app } = await askable(PLANNED);
    app.session.start();
    await settle();
    assert.equal(app.asksAboutPings, false);
  });

  for (const [minutes, phase, where] of [[5, 'won', 'on its win screen'], [60, 'asked', 'with “Did you get to it?”']] as const) {
    it(`comes after a timer, ${where}`, async () => {
      const { app, pass } = await askable(TAX);
      app.session.start();
      pass(minutes);
      app.session.tick();
      await settle();
      assert.deepEqual([app.session.getState().phase, app.asksAboutPings], [phase, true]);
    });
  }

  it('waits while a sheet is open, and while something is wrong', async () => {
    const { app, phone } = await askable(PLANNED);
    app.session.openSheet('look');
    assert.equal(app.asksAboutPings, false);
    app.session.closeSheet();
    assert.equal(app.asksAboutPings, true);
    outOfReach(phone);
    await app.session.capture('Call Sam');
    assert.equal(app.asksAboutPings, false);
  });

  it('is settled by what the phone was told', async () => {
    const { app, phone } = await askable(PLANNED);
    phone.says = 'no';
    await app.allowPings();
    assert.deepEqual([app.phoneSays.pings, app.asksAboutPings], ['no', false]);
  });

  for (const [days, isAsked] of [[0, false], [6, false], [7, true]] as const) {
    it(`${isAsked ? 'stands there again' : 'stays away'} ${days} days after “Not now”, also when Focus was closed meanwhile`, async () => {
      const { app, phone } = await askable(TAX);
      app.putOffPings();
      await settle();
      const { settings } = phone;
      const later = await openApp({ notes: TAX, prepare: (next) => Object.assign(next, { pingsAllowed: 'notAsked', settings }) });
      later.pass(days * 24 * 60);
      assert.equal(later.app.asksAboutPings, isAsked);
    });
  }
});

describe('the phone’s calendar', () => {
  const titles = ({ state }: Awaited<ReturnType<typeof openApp>>) => state().outside.appointments.map(({ title }) => title);
  const withMeeting = () => openApp({ prepare: (phone) => (phone.calendar = { appointments: [MEETING], allDay: [] }) });

  it('is asked for the first time it is wanted, and then shown', async () => {
    const opened = await withMeeting();
    assert.deepEqual([titles(opened), opened.phone.asked.includes('calendar.read')], [[], false]);
    await opened.app.showCalendar(true);
    assert.deepEqual([titles(opened), opened.state().unreadCalendars], [['Meeting'], 0]);
    await opened.app.showCalendar(false);
    assert.deepEqual(titles(opened), []);
  });

  for (const [says, sheet] of [['yes', null], ['no', 'settings']] as const) {
    it(`is a press away on the Day screen, which after a ${says} ${sheet ? 'leads to where that is said' : 'shows it'}`, async () => {
      const opened = await withMeeting();
      opened.phone.says = says;
      opened.app.session.connectCalendar();
      await settle();
      assert.deepEqual([opened.app.settings.showsCalendar, opened.state().sheet], [says === 'yes', sheet]);
    });
  }

  it('shows only what is in the calendars that the person picks', async () => {
    const opened = await withMeeting();
    await opened.app.showCalendar(true);
    await opened.app.chooseCalendars();
    assert.deepEqual(titles(opened), ['Meeting']);
    opened.phone.calendarToPick = { appointments: [{ ...MEETING, title: 'Choir' }], allDay: [] };
    await opened.app.chooseCalendars();
    assert.deepEqual(titles(opened), ['Choir']);
  });

  it('counts as one that could not be read when it fails', async () => {
    const opened = await openApp({ settings: { showsCalendar: true } });
    assert.deepEqual([titles(opened), opened.state().unreadCalendars], [[], 1]);
  });
});

describe('what the screens find on a phone', () => {
  it('“Keep going” runs as long as was set', async () => {
    const { app } = await openApp({ settings: { keepGoingMinutes: 45 } });
    assert.equal(app.session.keepGoingOffer, 45);
  });

  it('a task’s name opens what can be changed about it, since there is no note to open', async () => {
    const { app, state } = await openApp({ notes: TAX });
    app.session.openTask('Tax');
    await settle();
    assert.deepEqual([state().sheet, state().subject, app.session.isInObsidian], ['edit', 'Tax', false]);
  });

  it('nobody is sent to the note of a task that Focus cannot edit', async () => {
    const { app, state } = await openApp({ notes: { 'tasks/Tax.md': '---\n{ title: Tax }\n---\n' } });
    await app.session.notToday();
    assert.equal(state().problem, 'That task was written outside Focus, in a way Focus cannot edit. Nothing was changed.');
  });

  it('reminders are promised only when the phone may ring', async () => {
    const { app } = await openApp({ prepare: (phone) => (phone.pingsAllowed = 'no') });
    assert.match(app.session.aboutReminders ?? '', /More settings/);
    app.phoneSays = { ...app.phoneSays, pings: 'yes' };
    assert.match(app.session.aboutReminders ?? '', /^Your phone rings 10 minutes before/);
  });

  it('the day is planned between the two times that were set', async () => {
    const { app } = await openApp({ settings: { dayStart: '13:00', hardStop: '15:00' } });
    assert.deepEqual(app.session.day.rows(), [{ kind: 'free', start: 13 * 60, end: 15 * 60 }]);
  });
});
