import type { AiSettings } from './ai/provider.ts';

/** The three home-screen layouts, one from each designer. */
export type LayoutId = 'instrument' | 'lantern' | 'cove';

/** Everything about how Focus looks. Switchable at any time from the Look sheet. */
export interface Look {
  layout: LayoutId;
  /** A theme id from `ui/themes.ts`. */
  theme: string;
  /** Shows "4 min left" instead of a ticking seconds display, for days when a clock adds pressure. */
  quietClock: boolean;
}

export interface Settings {
  look: Look;
  ai: AiSettings;
  /** Vault folder that holds Focus's notes. */
  folder: string;
  /** `HH:MM` after which nothing is planned; shown on the clock. */
  hardStop: string;
}

export const DEFAULT_SETTINGS: Settings = {
  look: { layout: 'instrument', theme: 'graphite', quietClock: false },
  ai: { provider: 'none', apiKey: '', model: '', baseUrl: '' },
  folder: 'Focus',
  hardStop: '17:30',
};

/** Fills in anything missing from saved settings, so an older save keeps working after an update. */
export function withDefaults(saved: Partial<Settings> | null | undefined): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    look: { ...DEFAULT_SETTINGS.look, ...saved?.look },
    ai: { ...DEFAULT_SETTINGS.ai, ...saved?.ai },
  };
}
