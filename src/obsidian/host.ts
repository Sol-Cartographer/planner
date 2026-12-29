import { Notice, Platform, getLinkpath, requestUrl } from 'obsidian';
import type { App, PluginManifest } from 'obsidian';

import { createProvider } from '../ai/index.ts';
import { chosenAi } from '../ai/provider.ts';
import type { AiProvider, PostJson } from '../ai/provider.ts';
import { CalendarFeeds, calendarAddresses } from '../calendar/feeds.ts';
import { minuteOfDay } from '../core/alerts.ts';
import { handoffAddress } from '../core/handoff.ts';
import type { TidyConsent } from '../core/tidy.ts';
import { DEFAULT_SETTINGS } from '../settings.ts';
import type { HeapWay, Look, Settings } from '../settings.ts';
import type { NoteStore } from '../store/notes.ts';
import { Draft } from '../ui/draft.ts';
import type { RingList } from '../ui/ringlist.ts';
import type { Host } from '../ui/session.ts';
import { obsidianSurroundings } from './surroundings.ts';
import type { VaultFiles } from './vaultfiles.ts';

const NOTICE_MS = 8000;
const SOURCE_GONE = 'The note this came from is not there any more.';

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

/** What the host is given by the plugin, which owns the settings file. */
export interface HostContext {
  settings: () => Settings;
  manifest: PluginManifest;
  rings: RingList;
  saveLook: (look: Look) => void;
  saveHeapWay: (way: HeapWay) => void;
  saveTidyConsent: (consent: TidyConsent) => void;
}

/** Opens the file at this vault path and not a link to it, because Obsidian makes a new note for a link that leads nowhere. */
export async function openFile(app: App, path: string): Promise<void> {
  const file = app.vault.getFileByPath(path);
  if (file !== null) await app.workspace.getLeaf('tab').openFile(file);
}

async function openTaskNote(app: App, store: NoteStore, files: VaultFiles, id: string): Promise<void> {
  const path = await store.pathOf(id);
  if (path !== null) await openFile(app, files.fullPath(path));
}

/** Opens the note a task was sent from. When that note moves, Obsidian rewrites the link to it, and may leave only its name. */
async function openSource(app: App, files: VaultFiles, link: string): Promise<void> {
  // A relative link is counted from the task's own note, which is one folder down, in `tasks` and `archive` alike.
  const from = files.fullPath('tasks/any.md');
  const file = app.vault.getFileByPath(link) ?? app.metadataCache.getFirstLinkpathDest(getLinkpath(link), from);
  if (file === null) new Notice(SOURCE_GONE, NOTICE_MS);
  else await openFile(app, file.path);
}

/** The window of Obsidian's settings, which is no part of its public API. */
interface SettingsWindow {
  open(): void;
  /** Gives nothing back when there is no such page. */
  openTabById(id: string): unknown;
}

/** Opens this plugin's own page the way other plugins do it, or says where it is when Obsidian has changed that way. */
function openSettings(app: App, { id, name }: PluginManifest): void {
  const { setting } = app as unknown as { setting: SettingsWindow };
  try {
    setting.open();
    if (setting.openTabById(id)) return;
  } catch {
    // The notice says it all.
  }
  new Notice(`Open Obsidian’s settings and choose ${name} under “Community plugins”.`, NOTICE_MS);
}

/** What was half typed last time. Obsidian keeps it for this vault on this device, and in no note. */
function keptDraft(app: App, { id }: PluginManifest, what: 'draft' | 'heap'): Draft {
  const name = `${id}-${what}`;
  const kept = app.loadLocalStorage(name) as string | null;
  return new Draft(kept ?? '', (words) => app.saveLocalStorage(name, words || null));
}

/** What a Focus session needs from Obsidian. */
export function createHost(app: App, store: NoteStore, files: VaultFiles, context: HostContext): Host {
  const { settings, manifest } = context;
  const now = () => new Date();
  const feeds = new CalendarFeeds(async (address) => (await requestUrl(address)).text, now);
  const addresses = () => calendarAddresses(settings().calendars);
  const openPage = () => openSettings(app, manifest);
  return {
    now,
    notify,
    openTask: (id) => void openTaskNote(app, store, files, id),
    openNote: (link) => void openSource(app, files, link),
    draft: keptDraft(app, manifest, 'draft'),
    heap: keptDraft(app, manifest, 'heap'),
    heapWay: () => settings().heapWay,
    saveHeapWay: context.saveHeapWay,
    saveLook: context.saveLook,
    assistant: (): AiProvider | null => createProvider(chosenAi(settings().ai), postJson),
    timerStarted: (seconds) => {
      // Opening the address leaves Obsidian for the Shortcuts app, which sends the person back when it is done.
      const address = handoffAddress(settings().shortcut, Platform.isMobile, seconds);
      if (address !== null) window.open(address);
    },
    outside: (from, to) => feeds.read(addresses(), from, to),
    calendarConnected: () => addresses().length > 0,
    connectCalendar: openPage,
    openSettings: openPage,
    surroundings: obsidianSurroundings,
    planHours: () => {
      const { dayStart, hardStop } = settings();
      // Without a start that can be read, tomorrow would be planned from midnight.
      return { from: minuteOfDay(dayStart) === null ? DEFAULT_SETTINGS.dayStart : dayStart, until: hardStop };
    },
    startMinutes: () => settings().startMinutes,
    keepGoingMinutes: () => settings().keepGoingMinutes,
    version: () => manifest.version,
    tidyConsent: () => settings().tidy,
    saveTidyConsent: context.saveTidyConsent,
    rings: context.rings,
  };
}
