import type { Timer } from './session.ts';

/** `04:59`, or `5 min left` when the user has asked for a clock that does not tick. */
export function clockText(timer: Timer, quiet: boolean): string {
  if (quiet) {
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
