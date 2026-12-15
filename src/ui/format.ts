import type { TidyOffer } from '../core/tidy.ts';
import type { ClockLook } from '../settings.ts';
import type { Timer } from './session.ts';

/**
 * The time left as the clock switches ask for it: `04:59` with minutes and seconds, `5 min left`
 * with minutes only, and null when no numbers are wanted. Seconds alone mean nothing (a count of
 * seconds with no minutes cannot be read as a time), so seconds on with minutes off also gives null.
 */
export function clockText(timer: Timer, clock: Pick<ClockLook, 'minutes' | 'seconds'>): string | null {
  if (!clock.minutes) return null;
  if (!clock.seconds) {
    const minutes = Math.ceil(timer.left / 60);
    return minutes <= 1 ? 'Last minute' : `${minutes} min left`;
  }
  const minutes = String(Math.floor(timer.left / 60)).padStart(2, '0');
  const seconds = String(timer.left % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

/** How far through the timer we are, from 0 to 1. */
export function elapsedShare(timer: Timer): number {
  return timer.total === 0 ? 1 : (timer.total - timer.left) / timer.total;
}

/** `5 minutes` or `1 minute`, from a number of seconds. */
export function minutesText(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}

/** How long a whole task is expected to take: `30 minutes`, `2 hours`, `1.5 hours`. */
export function durationText(minutes: number): string {
  if (minutes < 90) return minutes === 1 ? '1 minute' : `${minutes} minutes`;
  const hours = Math.round(minutes / 30) / 2;
  return hours === 1 ? '1 hour' : `${hours} hours`;
}

/** `1 card today` or `3 cards today`. */
export function runSizeText(size: number): string {
  return size === 1 ? '1 card today' : `${size} cards today`;
}

/** `+1 timber`, `+2 timber · +1 stone`. */
export function rewardText(reward: { timber: number; stone: number }): string {
  const parts: string[] = [];
  if (reward.timber > 0) parts.push(`+${reward.timber} timber`);
  if (reward.stone > 0) parts.push(`+${reward.stone} stone`);
  return parts.join(' · ');
}

/** What a yes would do with the finished notes still among the open ones: `12 finished tasks move to archive`. */
function finishedPart(finished: number): string {
  return finished === 1 ? '1 finished task moves to archive' : `${finished} finished tasks move to archive`;
}

/** What a yes would do with the logs still kept by day: `9 daily logs are joined into one note per month`. */
function dailyLogsPart(dailyLogs: number): string {
  return dailyLogs === 1 ? "1 daily log is joined into its month's note" : `${dailyLogs} daily logs are joined into one note per month`;
}

/** Where the emptied daily notes go, said because "moved to the trash" could otherwise be taken for deleted. */
function trashPart(dailyLogs: number): string {
  return dailyLogs === 1 ? "the emptied daily note goes to the vault's trash" : "the emptied daily notes go to the vault's trash";
}

/**
 * The tidy question in full: exactly what would move and how many, and that nothing is deleted.
 * Only the parts that apply are said, so a count of none is never read out.
 */
export function tidyQuestion(offer: TidyOffer): string {
  const { finished, dailyLogs } = offer;
  if (dailyLogs === 0) return `${finishedPart(finished)}. Nothing is deleted.`;
  const moves = finished === 0 ? dailyLogsPart(dailyLogs) : `${finishedPart(finished)}, and ${dailyLogsPart(dailyLogs)}`;
  return `${moves}. Nothing is deleted: ${trashPart(dailyLogs)}.`;
}
