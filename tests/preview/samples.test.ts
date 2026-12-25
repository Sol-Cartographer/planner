import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { sampleCalendar, sampleSeed } from '../../preview/samples.ts';
import { minuteAt, toDay } from '../../src/core/dates.ts';
import { dayRows } from '../../src/core/dayplan.ts';
import { needsLayingOut } from '../../src/core/layout.ts';

/** Today's rows as the preview draws them when it is opened at this time. */
function rowsAt(time: string) {
  const now = new Date(`2026-12-15T${time}`);
  const { tasks = [], blocks = [], appointments = [] } = sampleSeed(now, { timer: null, untidy: false });
  const { appointments: outside } = sampleCalendar(now);
  return dayRows({ day: toDay(now), appointments, outside, blocks, tasks, from: 8 * 60, until: 17.5 * 60, now: minuteAt(now) });
}

describe('the preview’s sample day', () => {
  for (const time of ['08:30', '10:40', '14:00', '19:15']) {
    it(`has at ${time} something that went by, was worked on, is on now, and is ahead with a meeting in its way`, () => {
      const rows = rowsAt(time);
      assert.deepEqual(rows.flatMap((row) => (row.kind === 'block' ? [row.standing] : [])), ['gone', 'worked', 'now', 'ahead']);
      const ahead = rows.find((row) => row.kind === 'block' && row.standing === 'ahead');
      const meeting = rows.find((row) => row.kind === 'appointment' && row.outside && row.start > (ahead?.start ?? 0));
      assert.ok(ahead?.end && meeting && meeting.start < ahead.end);
      assert.ok(needsLayingOut(rows));
    });
  }
});
