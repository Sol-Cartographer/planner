import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays } from '../../src/core/dates.ts';
import type { Appointment, Block } from '../../src/core/types.ts';
import { widgetEntries } from '../../src/core/widget.ts';
import type { WidgetInput } from '../../src/core/widget.ts';
import { TODAY, makeTask } from '../helpers.ts';

const TOMORROW = addDays(TODAY, 1);
const DAY_AFTER = addDays(TODAY, 2);
const TEN = 10 * 60;

const RENT = { title: 'Pay the rent', step: 'Open the bank.' };
const TAX = makeTask({ id: 'tax', title: 'Tax return', step: 'Find last year’s return.' });
const TAX_BLOCK: Block = { day: TODAY, time: '14:00', minutes: 45, taskId: 'tax' };
const DENTIST: Appointment = { day: TODAY, time: '15:00', title: 'Dentist', minutes: null };

/** A morning with the rent in hand and nothing planned. */
function entries(changes: Partial<WidgetInput> = {}) {
  const nothingPlanned = { working: false, appointments: [], blocks: [], tasks: [TAX] };
  return widgetEntries({ today: TODAY, minute: TEN, next: RENT, nextTomorrow: RENT, ...nothingPlanned, ...changes });
}

/** What is over the title and the title, for every entry of a day. */
function titles(day: string, changes: Partial<WidgetInput>): string[] {
  return entries(changes).filter((entry) => entry.day === day).map(({ time, label, title }) => `${time} ${label}: ${title}`);
}

function ahead(day: string, changes: Partial<WidgetInput>): string[] {
  return entries(changes).filter((entry) => entry.day === day).map((entry) => `${entry.time} ${entry.ahead}`.trim());
}

describe('widgetEntries', () => {
  it('begins with what is in hand, from now', () => {
    const [first] = entries();
    assert.deepEqual(first, { day: TODAY, time: '10:00', label: '', title: 'Pay the rent', step: 'First: Open the bank.', ahead: '' });
  });

  it('says that nothing is waiting when nothing is', () => {
    assert.equal(entries({ next: null })[0]?.title, 'Nothing is waiting.');
  });

  it('names from tomorrow on what is next by then', () => {
    const onceItIsBack = { next: null, nextTomorrow: { title: 'Take the pills', step: '' } };
    assert.deepEqual(titles(TODAY, onceItIsBack), ['10:00 : Nothing is waiting.']);
    assert.deepEqual([TOMORROW, DAY_AFTER].flatMap((day) => titles(day, onceItIsBack)), ['00:00 : Take the pills', '00:00 : Take the pills']);
  });

  it('shows a planned task while it is its time, and then what was in hand again', () => {
    assert.deepEqual(titles(TODAY, { blocks: [TAX_BLOCK] }), [
      '10:00 : Pay the rent',
      '14:00 Planned for now: Tax return',
      '14:45 : Pay the rent',
    ]);
  });

  it('shows a task planned for now at once, unless a timer runs on something else', () => {
    const now: Block = { ...TAX_BLOCK, time: '09:45' };
    assert.equal(titles(TODAY, { blocks: [now] })[0], '10:00 Planned for now: Tax return');
    assert.equal(titles(TODAY, { blocks: [now], working: true })[0], '10:00 : Pay the rent');
  });

  it('shows the gentle step of a dreaded task', () => {
    const dreaded = { ...TAX, flaggedDread: true };
    const planned = entries({ blocks: [TAX_BLOCK], tasks: [dreaded] })[1];
    assert.equal(planned?.step, 'First: Only look. Find last year’s return.');
  });

  it('passes over a plan for a task that cannot be worked on', () => {
    assert.ok(entries({ blocks: [TAX_BLOCK], tasks: [{ ...TAX, waitingOn: 'Sam' }] }).every(({ title }) => title === 'Pay the rent'));
  });

  it('names the next thing with a time until it begins, and then the one after', () => {
    assert.deepEqual(ahead(TODAY, { appointments: [DENTIST], blocks: [TAX_BLOCK] }), [
      '10:00 Tax return at 14:00',
      '14:00 Dentist at 15:00',
      '14:45 Dentist at 15:00',
      '15:00',
      '15:30',
    ]);
  });

  it('names tomorrow’s only once it is tomorrow', () => {
    const tomorrow = { ...DENTIST, day: TOMORROW };
    assert.deepEqual(ahead(TODAY, { appointments: [tomorrow] }), ['10:00']);
    assert.equal(ahead(TOMORROW, { appointments: [tomorrow] })[0], '00:00 Dentist at 15:00');
  });

  it('ends with what is in hand and no time at all, however much is planned', () => {
    const last = entries({
      appointments: [{ ...DENTIST, day: DAY_AFTER }],
      blocks: [{ ...TAX_BLOCK, day: TOMORROW, time: '23:30', minutes: 90 }, { ...TAX_BLOCK, day: DAY_AFTER, time: '00:00' }],
    }).at(-1);
    assert.deepEqual(last, { day: DAY_AFTER, time: '00:00', label: '', title: 'Pay the rent', step: 'First: Open the bank.', ahead: '' });
  });

  it('shows the words of a link and not the link', () => {
    assert.equal(entries({ next: { title: 'Read [[Lease]]', step: '' } })[0]?.title, 'Read Lease');
  });
});
