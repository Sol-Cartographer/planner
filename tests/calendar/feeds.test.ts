import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import {
  calendarAddresses,
  CalendarFeeds,
  FRESH_FOR_MINUTES,
  GIVE_UP_AFTER_SECONDS,
  TRY_AGAIN_AFTER_MINUTES,
} from '../../src/calendar/feeds.ts';
import type { FetchText, StartTimer } from '../../src/calendar/feeds.ts';
import { calendar, event, SIGN_IN_PAGE } from './samples.ts';

const TODAY = '2026-12-24';

/** Part of the made-up addresses that is easy to spot if it ever leaks. */
const SECRET = 'private-0123456789abcdef';
const HOME = `https://calendar.example.com/${SECRET}/home.ics`;
const WORK = `https://calendar.example.com/${SECRET}/work.ics`;

const SWIM = calendar(event('DTSTART:20261224T090000', 'SUMMARY:Swim'), event('DTSTART;VALUE=DATE:20261225', 'SUMMARY:Day off'));
const CALL = calendar(event('DTSTART:20261224T080000', 'DURATION:PT30M', 'SUMMARY:Call'));

const never = new Promise<string>(() => {});

/**
 * Feeds with a network and a clock that are in the hands of the test. Each address answers with
 * what is set for it, and time passes only when the test says so.
 */
function makeFeeds(answers: Record<string, () => Promise<string>>) {
  let now = new Date(2026, 11, 24, 8, 0).getTime();
  const fetched: string[] = [];
  const timers = new Map<() => void, number>();

  const fetchText: FetchText = (address) => {
    fetched.push(address);
    const answer = answers[address];
    if (answer === undefined) throw new Error(`No answer was set for ${address}`);
    return answer();
  };
  const startTimer: StartTimer = (done, milliseconds) => {
    timers.set(done, milliseconds);
    return () => timers.delete(done);
  };
  const feeds = new CalendarFeeds(fetchText, () => new Date(now), startTimer);

  return {
    feeds,
    answers,
    /** Every address that was fetched, in order. */
    fetched,
    /** The waits under way, in milliseconds. */
    waits: () => [...timers.values()],
    timeUp: () => [...timers.keys()].forEach((done) => done()),
    pass: (minutes: number) => {
      now += minutes * 60 * 1000;
    },
    /** The titles on today, and how many addresses could not be read. */
    today: async (...addresses: string[]) => {
      const { outside, unread } = await feeds.read(addresses, TODAY, TODAY);
      return { titles: outside.appointments.map(({ title }) => title), unread };
    },
  };
}

const gives = (text: string) => async () => text;
const fails = (reason: string) => async () => {
  throw new Error(reason);
};

describe('calendarAddresses', () => {
  it('has one address per line, without the space around it and without empty lines', () => {
    assert.deepEqual(calendarAddresses(`  ${HOME}\t\r\n\r\n\n${WORK}`), [HOME, WORK]);
    assert.deepEqual(calendarAddresses(''), []);
  });

  it('turns webcal into https, and drops an address that is there already', () => {
    const webcal = HOME.replace('https', 'webcal');
    assert.deepEqual(calendarAddresses(`${webcal}\n${HOME}\nWEBCAL://calendar.example.com/a.ics`), [
      HOME,
      'https://calendar.example.com/a.ics',
    ]);
  });

  it('leaves out an address that would travel in the clear, and what is no address', () => {
    const lines = [
      'http://calendar.example.com/a.ics',
      'http://localhost.example.com/a.ics',
      'http://localhost@example.com/a.ics',
      'ftp://calendar.example.com/a.ics',
      'file:///calendar.ics',
      'javascript:alert(1)',
      'calendar.example.com/a.ics',
      'https://',
      'my work calendar',
    ];
    assert.deepEqual(calendarAddresses(lines.join('\n')), []);
  });

  it('keeps an address on this machine itself, which goes nowhere', () => {
    const lines = ['http://localhost:8080/a.ics', 'http://127.0.0.1/a.ics', 'http://[::1]:5232/a.ics'];
    assert.deepEqual(calendarAddresses(lines.join('\n')), lines);
  });
});

describe('CalendarFeeds', () => {
  it('has what all the calendars hold together, in order', async () => {
    const { feeds } = makeFeeds({ [HOME]: gives(SWIM), [WORK]: gives(CALL) });
    assert.deepEqual(await feeds.read([HOME, WORK], TODAY, '2026-12-25'), {
      outside: {
        appointments: [
          { day: TODAY, time: '08:00', title: 'Call', minutes: 30 },
          { day: TODAY, time: '09:00', title: 'Swim', minutes: null },
        ],
        allDay: [{ day: '2026-12-25', title: 'Day off' }],
      },
      unread: 0,
    });
  });

  it('has nothing, and nothing unread, when there are no addresses', async () => {
    const { feeds } = makeFeeds({});
    assert.deepEqual(await feeds.read([], TODAY, TODAY), { outside: { appointments: [], allDay: [] }, unread: 0 });
  });

  it('fetches an address again only when its text is no longer fresh', async () => {
    const { answers, fetched, pass, today } = makeFeeds({ [HOME]: gives(SWIM) });
    await today(HOME);
    answers[HOME] = gives(CALL);
    pass(FRESH_FOR_MINUTES - 1);
    assert.deepEqual(await today(HOME), { titles: ['Swim'], unread: 0 });
    assert.equal(fetched.length, 1);

    pass(1);
    assert.deepEqual(await today(HOME), { titles: ['Call'], unread: 0 });
    assert.equal(fetched.length, 2);
  });

  it('answers for other days from the text it holds', async () => {
    const { feeds, fetched } = makeFeeds({ [HOME]: gives(SWIM) });
    await feeds.read([HOME], TODAY, TODAY);
    const { outside } = await feeds.read([HOME], '2026-12-25', '2026-12-25');
    assert.deepEqual(outside.allDay, [{ day: '2026-12-25', title: 'Day off' }]);
    assert.equal(fetched.length, 1);
  });

  it('goes through a text once for the same days, since a large one takes seconds', async () => {
    const { feeds } = makeFeeds({ [HOME]: gives(SWIM) });
    const first = await feeds.read([HOME], TODAY, '2026-12-25');
    const second = await feeds.read([HOME], TODAY, '2026-12-25');
    assert.ok(first.outside.allDay[0]);
    assert.equal(second.outside.allDay[0], first.outside.allDay[0]);
  });

  it('fetches once for everyone who asks at the same moment', async () => {
    const { feeds, fetched, today } = makeFeeds({ [HOME]: gives(SWIM), [WORK]: gives(CALL) });
    const [first, second] = await Promise.all([today(HOME, WORK), today(HOME), feeds.read([HOME, HOME], TODAY, '2026-12-31')]);
    assert.deepEqual(first, { titles: ['Call', 'Swim'], unread: 0 });
    assert.deepEqual(second, { titles: ['Swim'], unread: 0 });
    assert.deepEqual(fetched, [HOME, WORK]);
  });

  it('counts an address that gives no calendar, and still has the others', async () => {
    const { today } = makeFeeds({ [HOME]: fails('offline'), [WORK]: gives(CALL), 'https://example.com': gives(SIGN_IN_PAGE) });
    assert.deepEqual(await today(HOME, WORK, 'https://example.com'), { titles: ['Call'], unread: 2 });
    assert.deepEqual(await today(HOME, HOME), { titles: [], unread: 1 });
  });

  it('leaves an address that failed alone for a minute, then tries again', async () => {
    const { answers, fetched, pass, today } = makeFeeds({ [HOME]: fails('offline') });
    assert.deepEqual(await today(HOME), { titles: [], unread: 1 });
    answers[HOME] = gives(SWIM);
    assert.deepEqual(await today(HOME), { titles: [], unread: 1 });
    assert.equal(fetched.length, 1);

    pass(TRY_AGAIN_AFTER_MINUTES);
    assert.deepEqual(await today(HOME), { titles: ['Swim'], unread: 0 });
    assert.equal(fetched.length, 2);
  });

  it('goes by the last good text while the address fails or gives something else', async () => {
    const { answers, pass, today } = makeFeeds({ [HOME]: gives(SWIM) });
    await today(HOME);
    const cutOff = CALL.slice(0, CALL.length - 20);
    for (const answer of [fails('offline'), gives(SIGN_IN_PAGE), gives(''), gives(cutOff)]) {
      answers[HOME] = answer;
      pass(FRESH_FOR_MINUTES);
      assert.deepEqual(await today(HOME), { titles: ['Swim'], unread: 0 });
    }
  });

  it('gives up on an address that takes too long, and goes by the last good text if there is one', async () => {
    const { answers, pass, timeUp, today, waits } = makeFeeds({ [HOME]: gives(SWIM), [WORK]: () => never });
    await today(HOME);
    answers[HOME] = () => never;
    pass(FRESH_FOR_MINUTES);

    const reading = today(HOME, WORK);
    assert.deepEqual(waits(), [GIVE_UP_AFTER_SECONDS * 1000, GIVE_UP_AFTER_SECONDS * 1000]);
    timeUp();
    assert.deepEqual(await reading, { titles: ['Swim'], unread: 1 });
  });

  it('calls the wait off as soon as there is an answer, good or bad', async () => {
    const { today, waits } = makeFeeds({ [HOME]: gives(SWIM), [WORK]: fails('offline') });
    await today(HOME, WORK);
    assert.deepEqual(waits(), []);
  });

  it('takes a fetch that breaks at once like any other that fails', async () => {
    const { today } = makeFeeds({});
    assert.deepEqual(await today(HOME), { titles: [], unread: 1 });
  });

  it('says nothing of the address, or of why it failed', async () => {
    const consoles = (['log', 'info', 'warn', 'error', 'debug'] as const).map((name) => mock.method(console, name, () => {}));
    try {
      const { feeds } = makeFeeds({ [HOME]: fails(`GET ${HOME} failed, status 404`), [WORK]: gives(`${SIGN_IN_PAGE}${WORK}`) });
      const reading = await feeds.read([HOME, WORK], TODAY, TODAY);
      assert.deepEqual(reading, { outside: { appointments: [], allDay: [] }, unread: 2 });
      assert.ok(!JSON.stringify([reading, feeds]).includes(SECRET));
      assert.deepEqual(consoles.map((spy) => spy.mock.callCount()), [0, 0, 0, 0, 0]);
    } finally {
      consoles.forEach((spy) => spy.mock.restore());
    }
  });

  it('waits by the real clock when it is given no timer', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const feeds = new CalendarFeeds(() => never, () => new Date(2026, 11, 24));
      let unread: number | null = null;
      const reading = feeds.read([HOME], TODAY, TODAY).then((read) => {
        unread = read.unread;
      });
      mock.timers.tick(GIVE_UP_AFTER_SECONDS * 1000 - 1);
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(unread, null);

      mock.timers.tick(1);
      await reading;
      assert.equal(unread, 1);
    } finally {
      mock.timers.reset();
    }
  });
});
