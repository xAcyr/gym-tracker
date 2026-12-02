// Prüft vor dem Veröffentlichen: node tools/check-sw.mjs
//  - Stehen alle App-Dateien in der Cache-Liste (ASSETS) von sw.js?
//  - Gibt es jede Datei aus ASSETS wirklich? (Sonst schlägt die Installation fehl.)
//  - Sind VERSION (sw.js) und APP_VERSION (js/config.js) gleich?

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const APP_DIRS = ['css', 'js', 'lib', 'icons'];
const APP_FILES = ['index.html', 'manifest.json'];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
const config = readFileSync(join(ROOT, 'js', 'config.js'), 'utf8');

const swVersion = sw.match(/const VERSION = '([^']+)'/)?.[1];
const appVersion = config.match(/APP_VERSION = '([^']+)'/)?.[1];
const assetsBlock = sw.match(/const ASSETS = \[([\s\S]*?)\];/)?.[1] ?? '';
const assets = [...assetsBlock.matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((a) => a !== './');

const onDisk = [
  ...APP_FILES.filter((f) => existsSync(join(ROOT, f))),
  ...APP_DIRS.flatMap((d) => walk(join(ROOT, d)).map((f) => relative(ROOT, f).split(sep).join('/'))),
];

const problems = [];
const notCached = onDisk.filter((f) => !assets.includes(f));
const missing = assets.filter((a) => !existsSync(join(ROOT, a)));
const duplicates = assets.filter((a, i) => assets.indexOf(a) !== i);

if (notCached.length) problems.push(`Nicht in ASSETS (offline nicht verfügbar):\n   ${notCached.join('\n   ')}`);
if (missing.length) problems.push(`In ASSETS, aber nicht vorhanden (Installation würde scheitern):\n   ${missing.join('\n   ')}`);
if (duplicates.length) problems.push(`Doppelt in ASSETS: ${duplicates.join(', ')}`);
if (!swVersion || swVersion !== appVersion) problems.push(`Versionen ungleich: sw.js ${swVersion} ↔ config.js ${appVersion}`);

console.log(`Version ${swVersion} · ${assets.length} Dateien im Offline-Cache`);
if (problems.length) {
  console.log(`\n✗ ${problems.length} Problem(e):\n`);
  problems.forEach((p) => console.log(` - ${p}\n`));
  process.exit(1);
}
console.log('✓ Alles in Ordnung.');
