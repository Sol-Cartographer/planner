import { Platform } from 'obsidian';
import type { Plugin } from 'obsidian';

import { toDay } from '../core/dates.ts';
import { RINGS_ADDRESS } from '../core/handoff.ts';
import type { Settings } from '../settings.ts';
import { NoteStore } from '../store/notes.ts';
import type { UnderWay } from '../store/underway.ts';
import { RingList } from '../ui/ringlist.ts';
import type { FocusSession } from '../ui/session.ts';
import { VaultFiles } from './vaultfiles.ts';
import type { FocusView } from './view.ts';

/** What the list has to know of the plugin. */
export interface RingContext {
  settings: () => Settings;
  underWay: UnderWay;
  views: () => FocusView[];
  /** That of the tab the person is in, or else of any; null while none is open. */
  session: () => FocusSession | null;
}

/** The list of what has to ring while Obsidian is closed, which is told when Obsidian is left and seen again. */
export function createRings(plugin: Plugin, { settings, underWay, views, session }: RingContext): RingList {
  const now = () => new Date();
  // Changes to files take turns. The list has files of its own, so that no note has to wait for it.
  const files = underWay.counted(new VaultFiles(plugin.app, () => settings().folder));
  const rings = new RingList({
    store: new NoteStore(files, () => toDay(now())),
    now,
    settings,
    state: () => session()?.getState() ?? null,
    isSeen: () => views().some(({ isSeen }) => isSeen),
    timer: () => views().find((view) => view.session?.running)?.session?.running ?? null,
    runShortcut: Platform.isMobile ? () => void window.open(RINGS_ADDRESS) : null,
  });
  plugin.registerDomEvent(document, 'visibilitychange', () => (document.hidden ? rings.leave() : rings.comeBack()));
  return rings;
}
