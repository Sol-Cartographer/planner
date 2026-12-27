import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

const INSTALL = resolve(import.meta.dirname, '../../tools/install.sh');

let room: string;
let plugin: string;

beforeEach(() => {
  room = mkdtempSync(join(tmpdir(), 'focus-install-'));
  plugin = join(room, 'vault/.obsidian/plugins/focus');
  mkdirSync(join(room, 'vault/.obsidian'), { recursive: true });
});

afterEach(() => rmSync(room, { recursive: true }));

/** Runs the script with a `curl` that hands out these files as the newest release, and fails for any other. */
function install(release: Record<string, string>): number | null {
  const shelf = join(room, 'release');
  const tools = join(room, 'tools');
  for (const folder of [shelf, tools]) mkdirSync(folder, { recursive: true });
  for (const [name, text] of Object.entries(release)) writeFileSync(join(shelf, name), text);
  // Its last two arguments are where the file goes and its address.
  writeFileSync(join(tools, 'curl'), `#!/bin/bash\ncp "${shelf}/$(basename "\${@: -1}")" "\${@: -2:1}" 2>/dev/null\n`);
  chmodSync(join(tools, 'curl'), 0o755);
  const env = { ...process.env, PATH: `${tools}:${process.env['PATH']}` };
  return spawnSync(INSTALL, [join(room, 'vault')], { env }).status;
}

/** What the script says to someone whose Obsidian knows these vaults and who names a folder that is not there. */
function missTheFolder(vaults: string[]): string {
  const obsidian = join(room, 'Library/Application Support/obsidian');
  mkdirSync(obsidian, { recursive: true });
  const known = Object.fromEntries(vaults.map((path, id) => [id, { path }]));
  writeFileSync(join(obsidian, 'obsidian.json'), JSON.stringify({ vaults: known }));
  return spawnSync(INSTALL, [join(room, 'nowhere')], { env: { ...process.env, HOME: room }, encoding: 'utf8' }).stderr;
}

describe('tools/install.sh', () => {
  const manifest = JSON.stringify({ id: 'focus', version: '9.9.9' });

  it('puts the newest release into the vault, and not what is in this folder', () => {
    assert.equal(install({ 'main.js': 'released', 'manifest.json': manifest, 'styles.css': '' }), 0);
    assert.equal(readFileSync(join(plugin, 'main.js'), 'utf8'), 'released');
  });

  it('leaves the settings in the vault alone', () => {
    mkdirSync(plugin, { recursive: true });
    writeFileSync(join(plugin, 'data.json'), 'mine');
    install({ 'main.js': '', 'manifest.json': manifest, 'styles.css': '' });
    assert.equal(readFileSync(join(plugin, 'data.json'), 'utf8'), 'mine');
  });

  it('changes nothing in the vault when a part of the release cannot be fetched', () => {
    assert.notEqual(install({ 'main.js': 'released', 'manifest.json': manifest }), 0);
    assert.equal(existsSync(plugin), false);
  });

  it('offers a line to copy for each vault that Obsidian knows, and none for one that is gone', () => {
    const vault = join(room, 'My notes ');
    mkdirSync(vault);
    const said = missTheFolder([vault, join(room, 'gone')]);
    assert.ok(said.endsWith(`copy its line:\n  ${INSTALL} ${room}/My\\ notes\\ \n`), said);
  });
});
