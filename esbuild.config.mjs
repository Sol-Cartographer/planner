/**
 * Builds Focus.
 *
 *   node esbuild.config.mjs            the Obsidian plugin, into build/plugin
 *   node esbuild.config.mjs --preview  the browser preview, into build/preview
 *
 * Both share every source file; only the entry point differs.
 */
import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const root = dirname(fileURLToPath(import.meta.url));
const preview = process.argv.includes('--preview');
const outdir = join(root, 'build', preview ? 'preview' : 'plugin');

/** Oldest engines we support. Both have `color-mix` and container queries, which the styles rely on. */
const target = ['chrome111', 'safari16.4'];

const shared = { bundle: true, target, logLevel: 'info', minify: !preview, sourcemap: preview };

await mkdir(outdir, { recursive: true });

await build({
  ...shared,
  entryPoints: [join(root, 'src/styles/index.css')],
  outfile: join(outdir, 'styles.css'),
});

if (preview) {
  await build({
    ...shared,
    entryPoints: [join(root, 'preview/main.tsx')],
    outfile: join(outdir, 'app.js'),
    format: 'iife',
  });
  await copyFile(join(root, 'preview/index.html'), join(outdir, 'index.html'));
} else {
  await build({
    ...shared,
    entryPoints: [join(root, 'src/main.ts')],
    outfile: join(outdir, 'main.js'),
    format: 'cjs',
    // Obsidian provides these at run time; bundling them would break the plugin.
    external: ['obsidian', 'electron', '@codemirror/*', '@lezer/*'],
  });
  await copyFile(join(root, 'manifest.json'), join(outdir, 'manifest.json'));
}
