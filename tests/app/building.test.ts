import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { it } from 'node:test';

it('the page is built into the folder that is named, also when its whole path is given', () => {
  const out = mkdtempSync(join(tmpdir(), 'focus-page-'));
  try {
    const root = resolve(import.meta.dirname, '../..');
    execFileSync(process.execPath, ['esbuild.config.mjs', '--app', `--out=${out}`], { cwd: root, stdio: 'ignore' });
    assert.deepEqual(readdirSync(out).sort(), ['app.js', 'index.html', 'styles.css']);
  } finally {
    rmSync(out, { recursive: true });
  }
});
