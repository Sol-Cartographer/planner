/**
 * The note that says what is next.
 *
 * Obsidian's own Home Screen widget can draw a note, so Focus keeps one that names the card in
 * hand, to be seen without opening the app. It is read stale, sometimes days after it was written,
 * and must still be true then: it names one thing or says nothing is waiting, and never says
 * "today", a count, a time or a date, or anything that could be read as a score.
 */

import { addDays } from './dates.ts';
import { FOCUS_ADDRESS } from './handoff.ts';
import { plainLogLine } from './logline.ts';
import { stepLine } from './minitasks.ts';
import { isDoneOn, rankTasks } from './rank.ts';
import { toCard } from './run.ts';
import type { Day, RunCard, Task } from './types.ts';

/** The one thing the note names: a task's title and the step to begin with. */
export interface NextUp {
  title: string;
  step: string;
}

export const NOTHING_WAITING = 'Nothing is waiting.';
export const INVITATION = 'Catch a thought and it becomes your first card.';

/** The last line. Tapping the widget opens this note, and the link is then the one tap back into Focus. */
export const LINK_TO_FOCUS = `[Open Focus](${FOCUS_ADDRESS})`;

const PARAGRAPH_BREAK = '\n\n';

/**
 * The card on screen. The title is the task's newest, since a card holds the copy from when the
 * run was built; the step is the card's own, which is gentler than the task's for a dreaded task
 * never started, or smaller after "I'm stuck".
 */
function inHand(card: RunCard, tasks: readonly Task[]): NextUp {
  const newest = tasks.find((task) => task.id === card.task.id) ?? card.task;
  return { title: newest.title, step: card.step };
}

/**
 * What tomorrow's ranking would offer first. Tomorrow and not today, because the note is mostly
 * read while Focus is closed, and a task put off with "Not today" is exactly what comes next.
 * One that was finished today and is back tomorrow is not named: it would look as if it was still to do.
 */
function firstOfTomorrow(tasks: readonly Task[], today: Day): NextUp | null {
  const [first] = rankTasks(tasks.filter((task) => !isDoneOn(task, today)), addDays(today, 1));
  // A card's step does not depend on its role, so any role gives the step that will be shown.
  return first === undefined ? null : { title: first.title, step: toCard(first, 'main').step };
}

/**
 * What is next as things stand, or null when nothing is waiting. A card on screen is still the
 * thing in hand while its timer runs, on its win screen and while it is asked about.
 */
export function nextUp(run: readonly RunCard[], position: number, tasks: readonly Task[], today: Day): NextUp | null {
  const card = run[position];
  return card === undefined ? firstOfTomorrow(tasks, today) : inHand(card, tasks);
}

/** The note's paragraphs above the link. Made plain, so the note never adds a backlink or a tag to the vault. */
function paragraphs(next: NextUp | null): string[] {
  if (next === null) return [NOTHING_WAITING, INVITATION];
  const title = plainLogLine(next.title);
  const step = plainLogLine(next.step);
  return step === '' ? [title] : [title, stepLine(step)];
}

/** The whole text of the note: plain paragraphs, the link last, one newline at the end. */
export function nextNoteText(next: NextUp | null): string {
  return `${[...paragraphs(next), LINK_TO_FOCUS].join(PARAGRAPH_BREAK)}\n`;
}
