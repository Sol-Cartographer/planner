import { Notice, Platform, requestUrl } from 'obsidian';
import type { App } from 'obsidian';

import { createProvider } from '../ai/index.ts';
import { handoffAddress } from '../core/handoff.ts';
import type { TidyConsent } from '../core/tidy.ts';
import type { AiProvider, PostJson } from '../ai/provider.ts';
import type { Look, Settings } from '../settings.ts';
import type { NoteStore } from '../store/notes.ts';
import type { Host } from '../ui/session.ts';
import type { VaultFiles } from './vaultfiles.ts';

/** How long an in-app notice stays up. */
const NOTICE_MS = 8000;

/**
 * A JSON POST through Obsidian, which is not subject to the browser's
 * cross-origin rules and works the same on Mac and iPhone. A refused request
 * resolves with the provider's own error body, so its message can be shown.
 */
export const postJson: PostJson = async (url, headers, body) => {
  const response = await requestUrl({ url, method: 'POST', headers, body: JSON.stringify(body), throw: false });
  try {
    return response.json as unknown;
  } catch {
    throw new Error(`The request failed (${response.status}).`);
  }
};

/**
 * Tells the user something now: always as a notice inside Obsidian, and on a
 * Mac also as a system notification, so it is seen when Obsidian is behind
 * another window. Obsidian on iPhone cannot post system notifications.
 */
export function notify(title: string, body: string): void {
  new Notice(`${title}\n${body}`, NOTICE_MS);
  if (!Platform.isDesktopApp || typeof Notification === 'undefined') return;
  try {
    new Notification(title, { body });
  } catch {
    // The in-app notice has already been shown, which is enough.
  }
}

/** What the host is given by the plugin, which owns the settings file and knows its own version. */
export interface HostContext {
  settings: () => Settings;
  /** The plugin's version, from its manifest. */
  version: string;
  saveLook: (look: Look) => void;
  saveTidyConsent: (consent: TidyConsent) => void;
}

/** Opens the file and not a link to it, because Obsidian makes a new note for a link that leads nowhere. */
async function openTaskNote(app: App, store: NoteStore, files: VaultFiles, id: string): Promise<void> {
  const path = await store.pathOf(id);
  const file = path === null ? null : app.vault.getFileByPath(files.fullPath(path));
  if (file !== null) await app.workspace.getLeaf('tab').openFile(file);
}

/** What a Focus session needs from Obsidian. */
export function createHost(app: App, store: NoteStore, files: VaultFiles, context: HostContext): Host {
  const { settings } = context;
  return {
    now: () => new Date(),
    notify,
    openTask: (id) => void openTaskNote(app, store, files, id),
    openNote: (path) => void app.workspace.openLinkText(path, '', 'tab'),
    saveLook: context.saveLook,
    assistant: (): AiProvider | null => createProvider(settings().ai, postJson),
    timerStarted: (seconds) => {
      // Opening the address leaves Obsidian for the Shortcuts app, which sends the person back when it is done.
      const address = handoffAddress(settings().shortcut, Platform.isMobile, seconds);
      if (address !== null) window.open(address);
    },
    outside: async () => ({ outside: { appointments: [], allDay: [] }, unread: 0 }),
    calendarConnected: () => false,
    connectCalendar: () => undefined,
    planHours: () => ({ from: settings().dayStart, until: settings().hardStop }),
    version: () => context.version,
    tidyConsent: () => settings().tidy,
    saveTidyConsent: context.saveTidyConsent,
  };
}
