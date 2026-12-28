/**
 * Focus's own address, and the address that hands a timer to an Apple Shortcut.
 *
 * A plugin cannot ring while Obsidian is paused, which on a phone is whenever
 * another app is in front. A Shortcut can: it is given the timer's length,
 * sets its own alarm, and sends the person straight back to Focus.
 */

/** The action Obsidian is asked to route to Focus: `obsidian://focus`. */
export const FOCUS_ACTION = 'focus';

/** The one address of Focus, for a Home Screen icon or a Shortcut. */
export const FOCUS_ADDRESS = `obsidian://${FOCUS_ACTION}`;

/** The parameter of the address that carries a thought to catch: `obsidian://focus?capture=Call%20Sam`. */
export const CAPTURE_PARAMETER = 'capture';

/** The parameter that names the screen to open: `obsidian://focus?screen=day`. */
export const SCREEN_PARAMETER = 'screen';

const RUN_SHORTCUT = 'shortcuts://x-callback-url/run-shortcut';

/** The address that runs the named Shortcut, handing it a text if there is one, and then returns to Focus. */
function runAddress(name: string, text: string | null = null): string {
  const values = [
    `name=${encodeURIComponent(name)}`,
    ...(text === null ? [] : ['input=text', `text=${encodeURIComponent(text)}`]),
    `x-success=${encodeURIComponent(FOCUS_ADDRESS)}`,
  ];
  return `${RUN_SHORTCUT}?${values.join('&')}`;
}

/** The address that runs the named Shortcut with the timer's length in seconds as its text. */
export function shortcutAddress(name: string, seconds: number): string {
  return runAddress(name, String(seconds));
}

/** The name of the Shortcut that makes reminders of what has to ring while Obsidian is closed (`rings.ts`). */
export const RINGS_SHORTCUT = 'Focus rings';

export const RINGS_ADDRESS = runAddress(RINGS_SHORTCUT);

/**
 * The address to open when a timer starts, or null when there is nothing to hand off: no Shortcut
 * was named, or this is a computer, where Obsidian keeps running and rings by itself.
 */
export function handoffAddress(shortcut: string, onMobile: boolean, seconds: number): string | null {
  const name = shortcut.trim();
  return name === '' || !onMobile ? null : shortcutAddress(name, seconds);
}

/**
 * The thought carried by an opened address, or null when it carries none. Obsidian reports a
 * parameter written without a value as the text "true", which nobody meant as a thought.
 */
export function thoughtFromAddress(parameters: Record<string, string | undefined>): string | null {
  const thought = (parameters[CAPTURE_PARAMETER] ?? '').trim();
  return thought === '' || thought === 'true' ? null : thought;
}

/** Whether an opened address asks for the Day screen. Any other name is ignored, and Focus opens as it always does. */
export function asksForDay(parameters: Record<string, string | undefined>): boolean {
  return parameters[SCREEN_PARAMETER] === 'day';
}

/** Whether an opened address asks for the place where a thought is caught, as the key of a phone's widget does. */
export function asksToCapture(parameters: Record<string, string | undefined>): boolean {
  return parameters[SCREEN_PARAMETER] === 'capture';
}
