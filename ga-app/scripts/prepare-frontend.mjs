#!/usr/bin/env node
/**
 * Stages the GreenAtlas website (repository root) into `ga-app/dist/`.
 *
 * Tauri refuses a `frontendDist` that contains its own `src-tauri/target`
 * folder, so the shell cannot point at the repository root directly. This
 * script copies only the web assets into `ga-app/dist/` and Tauri bundles that
 * folder instead. It runs automatically via `beforeBuildCommand` /
 * `beforeDevCommand`, and works on Windows, Linux and macOS (Node >= 16.7).
 *
 * Usage: node scripts/prepare-frontend.mjs
 */
import { cp, copyFile, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(here, '..'); // ga-app/
const webRoot = resolve(appDir, '..'); // repository root = the website
const outDir = resolve(appDir, 'dist');

/** Directories copied as-is from the repository root. */
const DIRS = ['css', 'js', 'icons', 'vendor', 'data'];

/** Standalone files copied from the repository root. */
const FILES = ['manifest.json', 'sw.js', '.nojekyll'];

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

for (const dir of DIRS) {
  const src = join(webRoot, dir);
  if (await exists(src)) {
    await cp(src, join(outDir, dir), { recursive: true });
  }
}

for (const name of await readdir(webRoot)) {
  if (name.toLowerCase().endsWith('.html')) {
    await copyFile(join(webRoot, name), join(outDir, name));
  }
}

for (const name of FILES) {
  const src = join(webRoot, name);
  if (await exists(src)) {
    await copyFile(src, join(outDir, name));
  }
}

const staged = await readdir(outDir);
console.log(`[prepare-frontend] staged ${staged.length} entries into ${outDir}`);
