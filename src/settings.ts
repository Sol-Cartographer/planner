import { NOTHING_TYPED } from './ai/provider.ts';
import type { AiChoice, ProviderSettings } from './ai/provider.ts';
import { USUAL_START_MINUTES } from './core/run.ts';
import { cleanTimer } from './core/tasks.ts';
import { NO_TIDY_CONSENT } from './core/tidy.ts';
import type { TidyConsent } from './core/tidy.ts';

/**
 * The home-screen designs. The first three follow the owner's brief for physical depth;
 * Folio and those after it were each drawn from a blank page.
 */
export type LayoutId = 'instrument' | 'lantern' | 'cove' | 'folio' | 'brace' | 'sill';

/** Everything about how Focus looks. Switchable at any time from the Look sheet. */
export interface Look {
  layout: LayoutId;
  /** A theme id from `ui/themes.ts`, `match` for the colours around Focus, or `own` for the person's own. */
  theme: string;
  /** The theme for when it is dark around Focus. Empty for the same one always. */
  darkTheme: string;
  /** An accent over whichever theme is shown. Empty for the theme's own. */
  accent: string;
  /** What the theme `own` is made from; null until the person makes one. */
  own: OwnColours | null;
  /** A shape id from `ui/shapes.ts`, or `designed` to keep each design's own corners. */
  shape: string;
  /** A font id from `ui/fonts.ts`, `theme` to follow the theme's font, `designed`, or `named` for `fontName`. */
  font: string;
  /** Any font on the device, by its name. */
  fontName: string;
  /** How large everything is drawn; one of `TEXT_SIZES` in `ui/fonts.ts`. */
  size: number;
  clock: ClockLook;
  parts: PartsLook;
}

/** The three colours a theme of one's own is worked out from, as `#RRGGBB`. */
export interface OwnColours {
  page: string;
  card: string;
  accent: string;
}

/** The parts of Focus a person can do without. What is off is not drawn anywhere; what was written with it stays in the notes. */
export interface PartsLook {
  urgency: boolean;
  minis: boolean;
  length: boolean;
  day: boolean;
  energy: boolean;
  island: boolean;
  done: boolean;
}

/**
 * What the running timer shows: three switches, all on unless turned off. Seconds are a finer
 * reading of the minutes, so without minutes they are not shown either; `ui/format.ts` holds that rule.
 */
export interface ClockLook {
  /** The time left as numbers. */
  minutes: boolean;
  /** `04:59` when on; "5 min left" when off, for days when a ticking clock adds pressure. */
  seconds: boolean;
  /** Each design's own drawing of how far the timer has come. */
  line: boolean;
}

/** What an iPhone is to ring while Obsidian is closed, by way of a shortcut (`core/rings.ts`). */
export interface RingSettings {
  on: boolean;
  /** Whether what was planned rings as an alarm, on silent too. */
  alarm: boolean;
  /** When the word a day comes, as `HH:MM`. Empty for never. */
  dailyWordAt: string;
}

/** What happens to the tasks that are found in a heap: they are shown first, or added at once. */
export type HeapWay = 'suggest' | 'doIt';

export interface Settings {
  look: Look;
  ai: AiChoice;
  heapWay: HeapWay;
  /** Vault folder that holds Focus's notes. */
  folder: string;
  /** `HH:MM` before which nothing is planned. */
  dayStart: string;
  /** `HH:MM` after which nothing is planned; shown on the clock. */
  hardStop: string;
  /** How long Start runs, in minutes, on every task that has no length of its own for it. */
  startMinutes: number;
  /** How long "Keep going" runs, in minutes; null while it grows with the person (`core/keepgoing.ts`). */
  keepGoingMinutes: number | null;
  /**
   * The name of an Apple Shortcut run when a timer starts on a phone or tablet, so it can ring at
   * the end while Obsidian is paused. Empty for none.
   */
  shortcut: string;
  rings: RingSettings;
  /** The addresses of the person's own calendars, one on a line. Each is a key to its calendar, so it is kept nowhere else. */
  calendars: string;
  /** What the person answered about tidying notes that already existed. */
  tidy: TidyConsent;
}

/** A look as an older version saved it: before 0.3.0 the clock was one switch, `quietClock`. */
type SavedLook = Partial<Look> & { quietClock?: boolean };
/** The assistant as any version saved it: up to 0.9.0 there was one key, model and address for whichever provider was chosen. */
type SavedAi = Partial<AiChoice & ProviderSettings>;
type SavedSettings = Partial<Omit<Settings, 'look' | 'ai' | 'rings' | 'tidy'>> & {
  look?: SavedLook;
  ai?: SavedAi;
  rings?: Partial<RingSettings>;
  tidy?: Partial<TidyConsent>;
};

const DEFAULT_CLOCK: ClockLook = { minutes: true, seconds: true, line: true };
const EVERY_PART: PartsLook = { urgency: true, minis: true, length: true, day: true, energy: true, island: true, done: true };
const DEFAULT_LOOK: Look = {
  layout: 'instrument',
  theme: 'graphite',
  darkTheme: '',
  accent: '',
  own: null,
  shape: 'designed',
  font: 'theme',
  fontName: '',
  size: 1,
  clock: DEFAULT_CLOCK,
  parts: EVERY_PART,
};

export const DEFAULT_SETTINGS: Settings = {
  look: DEFAULT_LOOK,
  ai: { provider: 'none', own: {} },
  heapWay: 'suggest',
  folder: 'Focus',
  dayStart: '08:00',
  hardStop: '17:30',
  startMinutes: USUAL_START_MINUTES,
  keepGoingMinutes: null,
  shortcut: '',
  rings: { on: false, alarm: true, dailyWordAt: '10:00' },
  calendars: '',
  tidy: NO_TIDY_CONSENT,
};

/**
 * A saved look in today's shape. The old "Quiet clock" showed minutes without seconds, so a save
 * that had it on becomes seconds off. A save that already has the three switches is left as it is.
 */
export function migrateLook(saved: SavedLook | undefined): Partial<Look> {
  const { quietClock, ...look } = saved ?? {};
  if (look.clock !== undefined || quietClock !== true) return look;
  return { ...look, clock: { ...DEFAULT_CLOCK, seconds: false } };
}

/**
 * A saved assistant in today's shape: the one key of an older version belongs to the provider chosen then.
 * Beside `own`, such a key was typed on a device that is still on 0.9.0, where the provider may have been
 * changed since. Nobody can say whose it is, as with "None", so it is left out.
 */
export function migrateAi(saved: SavedAi | undefined): AiChoice {
  const { provider = 'none', own, ...typed } = saved ?? {};
  if (own !== undefined || provider === 'none') return { provider, own: { ...own } };
  return { provider, own: { [provider]: { ...NOTHING_TYPED, ...typed } } };
}

/** Fills in anything missing from saved settings, so an older save keeps working after an update. */
export function withDefaults(saved: SavedSettings | null | undefined): Settings {
  const look = migrateLook(saved?.look);
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    look: { ...DEFAULT_LOOK, ...look, clock: { ...DEFAULT_CLOCK, ...look.clock }, parts: { ...EVERY_PART, ...look.parts } },
    ai: migrateAi(saved?.ai),
    startMinutes: cleanTimer(saved?.startMinutes) ?? DEFAULT_SETTINGS.startMinutes,
    keepGoingMinutes: cleanTimer(saved?.keepGoingMinutes),
    rings: { ...DEFAULT_SETTINGS.rings, ...saved?.rings },
    tidy: { ...NO_TIDY_CONSENT, ...saved?.tidy },
  };
}
