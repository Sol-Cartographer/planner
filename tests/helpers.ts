import type { Task } from '../src/core/types.ts';

/** The day every test treats as "today": a Tuesday with nothing special about it. */
export const TODAY = '2026-12-15';

/**
 * A plain open task, with any fields a test cares about replaced.
 * Frozen, so a function under test that changes its argument fails loudly.
 */
export function makeTask(overrides: Partial<Task> = {}): Task {
  return Object.freeze({
    id: 'task',
    title: 'Task',
    why: '',
    step: 'Open the file.',
    minutes: 25,
    urgency: null,
    miniTasks: [],
    due: null,
    comesBack: null,
    timer: null,
    reviewOn: null,
    waitingOn: null,
    created: '2026-12-01',
    done: null,
    lastDone: null,
    deferrals: 0,
    lastDeferred: null,
    flaggedDread: false,
    expected: null,
    felt: null,
    starts: 0,
    lastStarted: null,
    pickUp: '',
    source: null,
    ...overrides,
  });
}
