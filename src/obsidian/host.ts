import { Notice, Platform, requestUrl } from 'obsidian';
import type { App } from 'obsidian';

import { createProvider } from '../ai/index.ts';
import { handoffAddress } from '../core/handoff.ts';
import type { AiProvider, PostJson } from '../ai/provider.ts';
import type { Look, Settings } from '../settings.ts';
import type { VaultStore } from '../store/vault.ts';
import type { Host } from '../ui/session.ts';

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

/** What a Focus session needs from Obsidian. */
export function createHost(
  app: App,
  store: VaultStore,
  settings: () => Settings,
  saveLook: (look: Look) => void,
): Host {
  return {
    now: () => new Date(),
    notify,
    openTask: (id) => void app.workspace.openLinkText(store.taskPath(id), '', 'tab'),
    openNote: (path) => void app.workspace.openLinkText(path, '', 'tab'),
    saveLook,
    assistant: (): AiProvider | null => createProvider(settings().ai, postJson),
    timerStarted: (seconds) => {
      // Opening the address leaves Obsidian for the Shortcuts app, which sends the person back when it is done.
      const address = handoffAddress(settings().shortcut, Platform.isMobile, seconds);
      if (address !== null) window.open(address);
    },
  };
}
