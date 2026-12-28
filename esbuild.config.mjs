/**
 * Builds Focus.
 *
 *   node esbuild.config.mjs            the Obsidian plugin, into build/plugin
 *   node esbuild.config.mjs --app      the page of the iPhone app, into build/app
 *   node esbuild.config.mjs --preview  the browser preview, into build/preview
 *
 * All of them share the same source files; only the entry point differs. `--out=build/other` puts the result
 * in another folder, so that several people can look at their own work at the same time.
 */
import { appendFile, copyFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const root = dirname(fileURLToPath(import.meta.url));
const product = ['app', 'preview'].find((name) => process.argv.includes(`--${name}`)) ?? 'plugin';
const chosenFolder = process.argv.find((argument) => argument.startsWith('--out='))?.slice('--out='.length);
const outdir = resolve(root, chosenFolder ?? `build/${product}`);

/** Oldest engines we support. Both have `color-mix` and container queries, which the styles rely on. */
const target = ['chrome111', 'safari16.4'];

const isPreview = product === 'preview';
const shared = { bundle: true, target, logLevel: 'info', minify: !isPreview, sourcemap: isPreview, metafile: true };

const make = (from, to, options) => build({ ...shared, entryPoints: [join(root, from)], outfile: join(outdir, to), ...options });
const copy = (from, to) => copyFile(join(root, from), join(outdir, to));

/** Puts the licences of the libraries in a script at its end. They ask to go along with every copy, and minifying strips them. */
async function addNotices(script, { metafile }) {
  const libraries = new Set(Object.keys(metafile.inputs).flatMap((path) => /node_modules\/([^/]+)/.exec(path)?.[1] ?? []));
  const notice = async (name) => {
    const { version, license } = JSON.parse(await readFile(join(root, 'node_modules', name, 'package.json'), 'utf8'));
    const text = await readFile(join(root, 'node_modules', name, 'LICENSE'), 'utf8');
    return `${name} ${version}, ${license}\nSource: https://www.npmjs.com/package/${name}/v/${version}\n\n${text.trim()}`;
  };
  const all = await Promise.all([...libraries].sort().map(notice));
  await appendFile(join(outdir, script), `/*\nFocus contains these libraries, unchanged.\n\n${all.join('\n\n---\n\n')}\n*/\n`);
}

await mkdir(outdir, { recursive: true });

switch (product) {
  case 'plugin': {
    await make('src/styles/index.css', 'styles.css');
    // Obsidian provides these at run time; bundling them would break the plugin.
    const external = ['obsidian', 'electron', '@codemirror/*', '@lezer/*'];
    await addNotices('main.js', await make('src/main.ts', 'main.js', { format: 'cjs', external }));
    await copy('manifest.json', 'manifest.json');
    break;
  }
  case 'app':
    await make('src/app/app.css', 'styles.css');
    await addNotices('app.js', await make('src/app/main.tsx', 'app.js', { format: 'iife' }));
    await copy('src/app/index.html', 'index.html');
    break;
  case 'preview':
    await make('src/styles/index.css', 'styles.css');
    await make('preview/main.tsx', 'app.js', { format: 'iife' });
    // The app on a pretended phone, with the app's own styles.
    await make('src/app/app.css', 'phone.css');
    await make('preview/phone.tsx', 'phone.js', { format: 'iife' });
    for (const page of ['index.html', 'all.html', 'phone.html']) await copy(`preview/${page}`, page);
    break;
}
