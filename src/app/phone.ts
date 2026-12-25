/**
 * What the app's page asks of the phone, by name, and what comes back. The other end is the shell in
 * `ios/`: these names and shapes are the agreement between the two, and all of it is plain JSON.
 */

/** Whether a file was rewritten; if not, what it says instead of what was expected, null when it is not there. */
export type Swap = { done: true } | { done: false; is: string | null };

/** Paths are relative to the Focus folder, as in `Files`. */
export interface PhoneCalls {
  'files.list': (input: { folder: string }) => string[];
  /** Fails when the file is there but cannot be read, such as one that iCloud has not brought down yet. */
  'files.read': (input: { path: string }) => string | null;
  /** Writes `now` in one step with making sure that the file still says `was` (null: that there is none). */
  'files.swap': (input: { path: string; was: string | null; now: string }) => Swap;
  'files.move': (input: { from: string; to: string }) => boolean;
  'files.trash': (input: { path: string }) => boolean;
  'files.remove': (input: { path: string }) => void;
}

export type PhoneCall = keyof PhoneCalls;

export interface Phone {
  ask<Name extends PhoneCall>(name: Name, ...input: Parameters<PhoneCalls[Name]>): Promise<ReturnType<PhoneCalls[Name]>>;
}
