import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { settingsFrom } from '../../src/app/appsettings.ts';
import type { PhoneCall } from '../../src/app/phone.ts';
import { DEFAULT_SETTINGS } from '../../src/settings.ts';
import { newNote } from '../../src/store/tasknote.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { LATER, QUICK, TOMORROW, URGENT, minutesBeforeNoon, settle } from '../ui/sessions.ts';
import { makeApp, openApp, outOfReach, stillInICloud } from './apps.ts';

const noteOf = (task: { id: string }) => ({ [`tasks/${task.id}.md`]: newNote(makeTask(task)) });
const THREE_TASKS = { ...noteOf(URGENT), ...noteOf(QUICK), ...noteOf(LATER) };

const pingAt = (time: string) => ({ id: time, day: TODAY, time, title: '', body: '', taskId: 'later' });

/** The app with the second of its cards on screen, which only an opening afresh takes back to the first. */
async function openOnSecondCard() {
  const opened = await openApp({ notes: THREE_TASKS });
  opened.app.session.show(1);
  const cardId = () => opened.app.session.card?.task.id;
  assert.equal(cardId(), 'urgent');
  return { ...opened, cardId };
}

describe('coming back to the app', () => {
  for (const [minutes, card] of [[9, 'urgent'], [10, 'quick']] as const) {
    it(`after ${minutes} minutes shows ${card === 'quick' ? 'a planner opened afresh' : 'what was there, at the time it is now'}`, async () => {
      const { phone, pass, cardId, state } = await openOnSecondCard();
      phone.leave();
      pass(minutes);
      phone.comeBack();
      await settle();
      assert.deepEqual([cardId(), state().minute], [card, 12 * 60 + minutes]);
    });
  }

  it('opens afresh also when the clock of the page wakes up before the phone says a word', async () => {
    const { news, pass, cardId } = await openOnSecondCard();
    pass(60);
    await news.beat();
    assert.equal(cardId(), 'quick');
  });

  it('changes nothing while something is being typed, not even the day', async () => {
    const { phone, pass, hands, cardId, state } = await openOnSecondCard();
    hands.typing = true;
    pass(24 * 60);
    phone.tell({ name: 'front' });
    await settle();
    assert.deepEqual([cardId(), state().today], ['urgent', TODAY]);
    hands.typing = false;
    phone.tell({ name: 'front' });
    await settle();
    assert.equal(state().today, TOMORROW);
  });

  it('opens afresh once the typing is over, also when the person was away before it', async () => {
    const { phone, news, pass, hands, cardId } = await openOnSecondCard();
    hands.typing = true;
    phone.leave();
    pass(60);
    phone.comeBack();
    await settle();
    hands.typing = false;
    await news.beat();
    assert.equal(cardId(), 'quick');
  });

  it('finds out what was changed in the phone’s settings', async () => {
    const { app, phone } = await openApp();
    phone.pingsAllowed = 'no';
    phone.tell({ name: 'front' });
    await settle();
    assert.equal(app.phoneSays.pings, 'no');
  });

  it('reads the notes again when some could not be read before', async () => {
    const { phone, news, state } = await makeApp({ notes: THREE_TASKS, prepare: outOfReach });
    await news.begin();
    assert.equal(state().ready, false);
    phone.files.before = () => {};
    phone.tell({ name: 'front' });
    await settle();
    assert.equal(state().run.length, 2);
  });
});

describe('half a minute later', () => {
  it('keeps up with the clock and leaves the card alone', async () => {
    const { news, pass, cardId, state } = await openOnSecondCard();
    pass(1);
    await news.beat();
    assert.deepEqual([cardId(), state().minute], ['urgent', 12 * 60 + 1]);
  });

  it('finds a folder that was out of reach, and does what a press on a ping has waited to do', async () => {
    const { phone, news, state } = await makeApp({
      notes: THREE_TASKS,
      prepare: (one) => {
        outOfReach(one);
        one.press(pingAt('11:59'), 'start', minutesBeforeNoon(1));
      },
    });
    await news.begin();
    await news.beat();
    assert.equal(state().ready, false);
    phone.files.before = () => {};
    await news.beat();
    assert.deepEqual([state().ready, state().phase], [true, 'running']);
  });
});

describe('notes that were changed by something else', () => {
  it('show on the screen: a task, a new one, one that is gone, and the plan', async () => {
    const { phone, app, state } = await openApp({ notes: { ...noteOf(URGENT), ...noteOf(QUICK) } });
    phone.changeUnderneath('tasks/urgent.md', newNote({ ...URGENT, title: 'Very urgent' }));
    phone.changeUnderneath('tasks/quick.md', null);
    phone.changeUnderneath('tasks/later.md', newNote(LATER));
    phone.changeUnderneath('plan.md', `- ${TODAY} 15:00-15:30 [[later]]\n`);
    await settle();
    assert.deepEqual(state().tasks.map(({ title }) => title), ['Very urgent', 'Later']);
    assert.equal(app.session.day.nextBlock('later')?.time, '15:00');
  });
});

describe('a thought that was said to the phone', () => {
  const taskTitles = ({ state }: Awaited<ReturnType<typeof openApp>>) => state().tasks.map(({ title }) => title);

  it('is a task at once while Focus is open', async () => {
    const opened = await openApp();
    opened.phone.catchThought('Call the bank');
    await settle();
    assert.deepEqual(taskTitles(opened), ['Call the bank']);
  });

  it('is a task as soon as the person comes back', async () => {
    const opened = await openApp();
    opened.phone.leave();
    opened.phone.catchThought('Call the bank');
    opened.phone.comeBack();
    await settle();
    assert.deepEqual(taskTitles(opened), ['Call the bank']);
  });

  it('is a task at the next news when it could not be saved at once', async () => {
    const opened = await openApp();
    const { phone } = opened;
    phone.before = (name) => {
      if (name === 'files.swap') throw new Error('The phone is full.');
    };
    phone.catchThought('Call the bank');
    await settle();
    assert.deepEqual(taskTitles(opened), []);
    phone.before = () => {};
    phone.tell({ name: 'front' });
    await settle();
    assert.deepEqual(taskTitles(opened), ['Call the bank']);
  });
});

describe('a press on a ping', () => {
  const planned = (...lines: string[]) => ({ ...THREE_TASKS, 'plan.md': lines.map((line) => `- ${TODAY} ${line}\n`).join('') });

  it('that came with the app closed does its work once the notes are read', async () => {
    const { phone, state } = await openApp({
      notes: planned('11:55-12:20 [[later]]'),
      prepare: (one) => one.press(pingAt('11:55'), 'start', minutesBeforeNoon(1)),
    });
    assert.equal(state().phase, 'running');
    assert.equal(phone.timer?.title, 'Later');
  });

  it('is not asked for while a note cannot be read, because what it is about may be missing', async () => {
    const { phone } = await openApp({ prepare: stillInICloud('plan.md') });
    assert.ok(!phone.asked.includes('pings.pressed'));
  });

  it('waits for a note that is still on its way, and so do those after it', async () => {
    const { phone, pass, now, state } = await openApp({ notes: planned('12:30-13:00 [[urgent]]', '12:40-13:00 [[quick]]') });
    const putAway = () => state().tasks.filter(({ reviewOn }) => reviewOn === TOMORROW).map(({ id }) => id);
    phone.leave();
    pass(45);
    for (const ping of [...phone.rung]) phone.press(ping, 'notToday', now());
    stillInICloud('tasks/urgent.md')(phone);
    phone.comeBack();
    await settle();
    assert.deepEqual(putAway(), []);

    phone.files.before = () => {};
    phone.tell({ name: 'filesChanged', paths: ['tasks/urgent.md'] });
    await settle();
    assert.deepEqual(putAway(), ['quick', 'urgent']);
    assert.deepEqual(await phone.ask('pings.pressed'), []);
  });

  it('on Later rings an hour later, once, also when the app could not move the time at first', async () => {
    const { app, phone } = await openApp({
      notes: planned('11:55-12:20 [[later]]'),
      prepare: (one) => {
        one.press(pingAt('11:55'), 'later', minutesBeforeNoon(5));
        one.before = (name) => {
          if (name === 'files.swap') throw new Error('The phone is full.');
        };
      },
    });
    const times = () => phone.pings.map(({ time }) => time);
    assert.deepEqual([app.session.day.nextBlock('later')?.time, times()], ['11:55', ['12:55', '17:30']]);

    phone.before = () => {};
    phone.tell({ name: 'front' });
    await settle();
    assert.deepEqual([app.session.day.nextBlock('later')?.time, times()], ['12:55', ['12:55', '17:30']]);
  });

  it('starts the timer on a planner that was opened afresh after a long time away', async () => {
    const { phone, pass, now, app, state } = await openApp({ notes: THREE_TASKS });
    phone.leave();
    pass(120);
    phone.press(pingAt('14:00'), 'start', now());
    await settle();
    assert.deepEqual([app.session.card?.task.id, state().phase], ['later', 'running']);
  });
});

describe('an address that opened the app', () => {
  const follow = async (address: string) => {
    const opened = await openApp({ notes: THREE_TASKS });
    opened.app.session.setMode('full');
    opened.phone.tell({ name: 'opened', url: address });
    await settle();
    return opened;
  };

  for (const [address, mode, sheet] of [
    ['focus://open', 'calm', null],
    ['focus://open?screen=day', 'day', null],
    ['focus://open?screen=capture', 'calm', 'capture'],
    ['focus://open?screen=night', 'calm', null],
  ] as const) {
    it(`${address} shows ${sheet ? 'where a thought is caught' : mode === 'day' ? 'the day' : 'the card'}`, async () => {
      const { state } = await follow(address);
      assert.deepEqual([state().mode, state().sheet], [mode, sheet]);
    });
  }

  it('leads to the card when the day is switched off', async () => {
    const parts = { ...DEFAULT_SETTINGS.look.parts, day: false };
    const { phone, state } = await openApp({ settings: { look: { ...DEFAULT_SETTINGS.look, parts } } });
    phone.tell({ name: 'opened', url: 'focus://open?screen=day' });
    await settle();
    assert.equal(state().mode, 'calm');
  });

  it('hands over a thought, which becomes a task', async () => {
    const { state } = await follow('focus://open?capture=Call%20Sam%20%26%20Ines');
    assert.equal(state().tasks.at(-1)?.title, 'Call Sam & Ines');
  });

  it('has the phone keep the words of a thought as soon as it comes, also while the notes are still being read', async () => {
    const { phone, news } = await makeApp();
    phone.before = (name) => (name.startsWith('files.') ? new Promise(() => {}) : undefined);
    void news.begin();
    phone.tell({ name: 'opened', url: 'focus://open?capture=Call%20Sam' });
    await settle();
    assert.equal(settingsFrom(phone.settings).draft, 'Call Sam');
  });

  const phoneIsFull = (name: PhoneCall) => {
    if (name === 'files.swap') throw new Error('The phone is full.');
  };

  it('shows a thought that could not be saved where it can be saved again', async () => {
    const { phone, state } = await openApp();
    phone.before = phoneIsFull;
    phone.tell({ name: 'opened', url: 'focus://open?screen=day&capture=Call%20Sam' });
    await settle();
    const { mode, sheet, draft } = state();
    assert.deepEqual({ mode, sheet, draft }, { mode: 'calm', sheet: 'capture', draft: 'Call Sam' });
  });

  for (const [what, address, before] of [
    ['asks for the field for a thought', 'focus://open?screen=capture', () => {}],
    ['brings a thought that cannot be saved', 'focus://open?capture=Call%20Sam', phoneIsFull],
  ] as const) {
    it(`has the phone show its keyboard when it ${what}, because nobody has touched the field`, async () => {
      const { phone } = await openApp();
      phone.before = before;
      phone.tell({ name: 'opened', url: address });
      await settle();
      assert.ok(phone.asked.includes('phone.keyboard'));
    });
  }

  it('leads nowhere while the folder is out of reach, and its thought is kept', async () => {
    const { phone, news, state } = await makeApp({ prepare: outOfReach });
    await news.begin();
    phone.tell({ name: 'opened', url: 'focus://open?capture=Call%20Sam' });
    await settle();
    assert.deepEqual([state().sheet, state().draft], [null, 'Call Sam']);
  });
});

it('waits with what the phone tells while the notes are read, so that they are read once', async () => {
  const { phone, news, state } = await makeApp({ notes: THREE_TASKS });
  let readings = 0;
  phone.files.before = (step, path) => (readings += Number(step === 'read' && path === 'plan.md'));
  void news.begin();
  phone.tell({ name: 'opened', url: 'focus://open?screen=day' });
  await settle();
  assert.deepEqual([state().mode, readings], ['day', 1]);
});

it('goes on with the next piece of news when one fails', async () => {
  const { news, state } = await openApp();
  await assert.rejects(news.hear({ name: 'opened', url: 'no address' }));
  await news.hear({ name: 'opened', url: 'focus://open?screen=day' });
  assert.equal(state().mode, 'day');
});

it('goes on while a question of the phone waits for its answer', async () => {
  const { app, phone, state } = await openApp();
  phone.before = (name) => (name === 'pings.ask' ? new Promise(() => {}) : undefined);
  void app.allowPings();
  phone.tell({ name: 'opened', url: 'focus://open?screen=day' });
  await settle();
  assert.equal(state().mode, 'day');
});
