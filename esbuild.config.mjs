/**
 * Builds Focus.
 *
 *   node esbuild.config.mjs            the Obsidian plugin, into build/plugin
 *   node esbuild.config.mjs --preview  the browser preview, into build/preview
 *
 * Both share every source file; only the entry point differs. `--out=build/other` puts the result
 * in another folder, so that several people can look at their own work at the same time.
 */
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const root = dirname(fileURLToPath(import.meta.url));
const preview = process.argv.includes('--preview');
const chosenFolder = process.argv.find((argument) => argument.startsWith('--out='))?.slice('--out='.length);
const outdir = join(root, chosenFolder ?? (preview ? 'build/preview' : 'build/plugin'));

/** Oldest engines we support. Both have `color-mix` and container queries, which the styles rely on. */
const target = ['chrome111', 'safari16.4'];

const shared = { bundle: true, target, logLevel: 'info', minify: !preview, sourcemap: preview };

/** The libraries inside `main.js` with their licences, which ask to go along with every copy and which minifying strips. */
async function notices() {
  const packageOf = async (folder) => JSON.parse(await readFile(join(root, folder, 'package.json'), 'utf8'));
  const { dependencies } = await packageOf('.');
  const notice = async (name) => {
    const { version, license } = await packageOf(`node_modules/${name}`);
    const text = await readFile(join(root, 'node_modules', name, 'LICENSE'), 'utf8');
    return `${name} ${version}, ${license}\nSource: https://www.npmjs.com/package/${name}/v/${version}\n\n${text.trim()}`;
  };
  const all = await Promise.all(Object.keys(dependencies).map(notice));
  return `/*\nFocus contains these libraries, unchanged.\n\n${all.join('\n\n---\n\n')}\n*/`;
}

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
  for (const page of ['index.html', 'all.html']) await copyFile(join(root, 'preview', page), join(outdir, page));
} else {
  await build({
    ...shared,
    entryPoints: [join(root, 'src/main.ts')],
    outfile: join(outdir, 'main.js'),
    format: 'cjs',
    footer: { js: await notices() },
    // Obsidian provides these at run time; bundling them would break the plugin.
    external: ['obsidian', 'electron', '@codemirror/*', '@lezer/*'],
  });
  await copyFile(join(root, 'manifest.json'), join(outdir, 'manifest.json'));
}
