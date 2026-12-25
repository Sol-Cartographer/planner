/** The plugin over a stand-in for Obsidian, used as a person uses it. */

import { afterEach, mock } from 'node:test';

import type { App, PluginManifest } from 'obsidian';

import type { FocusView } from '../../src/obsidian/view.ts';
import type { Settings } from '../../src/settings.ts';
import { settle } from '../ui/sessions.ts';
import { Modal, Notice, Setting, network } from './obsidian.ts';
import type { Plugin } from './obsidian.ts';
import { StandInApp } from './standin.ts';

const { default: FocusPlugin } = await import('../../src/main.ts');

const MANIFEST = { id: 'focus', name: 'Focus', version: '0.6.0' } as PluginManifest;

const apps: StandInApp[] = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    app.plugin?.unload();
    for (const { view } of app.workspace.leaves) await view?.close();
  }
  Notice.told = [];
  Modal.open = [];
  network.clear();
  mock.timers.reset();
});

/** Lets a chain of reading and writing notes come to its end. */
export async function settled(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) await settle();
}

/** The plugin over a vault with these notes, on a device that may have kept something from before. */
export async function loadPlugin(texts: Record<string, string> = {}, settings: Partial<Settings> = {}, device?: StandInApp['device']) {
  const app = new StandInApp(texts, device);
  apps.push(app);
  const plugin = new FocusPlugin(app as unknown as App, MANIFEST);
  /** The same plugin, with what it told Obsidian. */
  const told = plugin as unknown as Plugin;
  app.plugin = told;
  told.data = settings;
  app.vault.isOpen = false;
  await plugin.onload();
  app.vault.isOpen = true;

  const command = (name: string) => told.commands.find((candidate) => candidate.name === name);
  return {
    app,
    plugin,
    told,
    /** The session of the open tab; fails when there is none. */
    session: () => {
      const session = (app.workspace.leaves[0]?.view as unknown as FocusView | undefined)?.session;
      if (!session) throw new Error('No tab is open.');
      return session;
    },
    isOffered: (name: string) => command(name)?.checkCallback?.(true) ?? command(name) !== undefined,
    run: async (name: string) => {
      command(name)?.checkCallback?.(false);
      command(name)?.callback?.();
      await settled();
    },
    openAddress: async (parameters: Record<string, string>) => {
      told.addresses.get('focus')?.(parameters);
      await settled();
    },
    /** Focus's own page of settings. */
    page: {
      open: () => told.settingTabs[0]?.display(),
      /** Letter by letter, as a person does. */
      type: (field: string, text: string) => {
        for (let length = 1; length <= text.length; length += 1) Setting.named.get(field)?.type(text.slice(0, length));
      },
      leave: async () => {
        told.settingTabs[0]?.hide();
        await settled();
      },
    },
  };
}
