import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import * as obsidian from './obsidian/obsidian.ts';
import { StandInApp } from './obsidian/standin.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
/** A folder of its own, so that two test runs at once do not take it from each other. */
const OUT = `build/plugin-test-${process.pid}`;
const APP_OUT = `build/app-test-${process.pid}`;

const read = (path: string) => readFileSync(`${root}${path}`, 'utf8');
const LIBRARIES = Object.keys(JSON.parse(read('package.json')).dependencies).map((name) => JSON.parse(read(`node_modules/${name}/package.json`)));

function build(folder: string, ...options: string[]): void {
  execFileSync(process.execPath, ['esbuild.config.mjs', `--out=${folder}`, ...options], { cwd: root, stdio: 'ignore' });
}

describe('the built plugin', () => {
  before(() => build(OUT));
  after(() => rmSync(`${root}${OUT}`, { recursive: true }));

  it('loads the way Obsidian loads it, and starts', async () => {
    const module = { exports: {} as { default: new (...args: unknown[]) => obsidian.Plugin & { onload(): Promise<void> } } };
    const require = (name: string) => (name === 'obsidian' ? obsidian : assert.fail(`There is no ${name} in Obsidian.`));
    new Function('require', 'module', 'exports', read(`${OUT}/main.js`))(require, module, module.exports);
    const plugin = new module.exports.default(new StandInApp(), JSON.parse(read(`${OUT}/manifest.json`)));
    await plugin.onload();
    plugin.unload();
    assert.ok(plugin.commands.length > 0);
  });

  it('carries the licence of every library in it', () => {
    const plugin = read(`${OUT}/main.js`);
    for (const { name, version, license } of LIBRARIES) {
      assert.ok(plugin.includes(`${name} ${version}, ${license}`), name);
      assert.ok(plugin.includes(read(`node_modules/${name}/LICENSE`).trim()), `the text of ${license}`);
    }
  });

  it('holds nothing of the iPhone app', () => {
    assert.doesNotMatch(read(`${OUT}/main.js`) + read(`${OUT}/styles.css`), /focusFromPhone|pings\.set|safe-area-inset/);
  });
});

describe('the built page of the iPhone app', () => {
  before(() => build(APP_OUT, '--app'));
  after(() => rmSync(`${root}${APP_OUT}`, { recursive: true }));

  it('is one page with one script and one stylesheet, which it names', () => {
    const page = read(`${APP_OUT}/index.html`);
    assert.deepEqual(readdirSync(`${root}${APP_OUT}`).sort(), ['app.js', 'index.html', 'styles.css']);
    for (const file of ['./app.js', './styles.css']) assert.ok(page.includes(`"${file}"`), file);
  });

  it('has no way to talk to a server, as the settings page promises', () => {
    assert.doesNotMatch(read(`${APP_OUT}/app.js`), /\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/);
    assert.doesNotMatch(read(`${APP_OUT}/styles.css`), /@import|url\("?http/);
  });

  it('carries the licences of the libraries that are in it, and of no other', () => {
    const script = read(`${APP_OUT}/app.js`);
    assert.deepEqual(LIBRARIES.filter(({ name, version }) => script.includes(`${name} ${version}, `)).map(({ name }) => name), ['preact', 'yaml']);
  });
});
