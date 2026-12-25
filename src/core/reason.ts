import { daysBetween, shortDate } from './dates.ts';
import { startBy } from './startby.ts';
import type { Day, RunCard } from './types.ts';
import { URGENT_FROM } from './urgency.ts';

/**
 * Why this card, in plain words.
 *
 * Prioritising is the hard part for the person using this, so the planner
 * does it for them. A card that arrives with no reason asks for trust it has
 * not earned; one short line saying why it is first is enough. The person's
 * own "why it matters" always comes first, and this is the fallback.
 */
export function whyNow(card: RunCard, today: Day): string {
  const { task } = card;
  if (task.why !== '') return task.why;

  if (task.due !== null) {
    const days = daysBetween(today, task.due);
    if (days < 0) return 'Its date has passed. A first step still counts.';
    if (days === 0) return 'It is due today.';
    if (days === 1) return 'It is due tomorrow.';
    const start = startBy(task);
    if (start !== null && start <= today) return `Starting now leaves room before ${shortDate(task.due)}.`;
  }
  if (task.urgency !== null && task.urgency >= URGENT_FROM) return 'You called this one urgent.';
  if (card.dreaded) return 'It keeps slipping, so today it is only a look.';
  if (card.role === 'warmUp') return 'A quick one to get moving.';
  return '';
}
