// Lokaler Testserver ohne Abhängigkeiten.
//   node tools/serve.mjs           → http://localhost:8080 (nur dieser PC, immer frische Dateien)
//   node tools/serve.mjs --pages   → http://localhost:8090/gym-tracker/ – verhält sich wie GitHub Pages
//                                    (Unterpfad, 10 Minuten HTTP-Cache), zum Testen vor dem Veröffentlichen
//   node tools/serve.mjs --lan     → zusätzlich im WLAN erreichbar (ohne HTTPS: kein Service Worker auf dem Handy)
// "localhost" gilt als sicherer Kontext: Service Worker und Installation funktionieren dort.

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const LAN = process.argv.includes('--lan');
const PAGES = process.argv.includes('--pages');
const PREFIX = PAGES ? '/gym-tracker' : '';
const PORT = Number(process.env.PORT || (PAGES ? 8090 : 8080));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

const notFound = (res) => res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Nicht gefunden');

const server = createServer(async (req, res) => {
  try {
    let urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);

    if (PAGES) {
      if (urlPath === '/' || urlPath === PREFIX) {
        res.writeHead(301, { Location: `${PREFIX}/` }).end();
        return;
      }
      if (!urlPath.startsWith(`${PREFIX}/`)) {
        notFound(res);
        return;
      }
      urlPath = urlPath.slice(PREFIX.length);
    }

    if (urlPath.endsWith('/')) urlPath += 'index.html';
    const file = resolve(ROOT, `.${urlPath}`);
    if (file !== ROOT && !file.startsWith(ROOT + sep)) {
      res.writeHead(403).end();
      return;
    }
    const info = await stat(file);
    if (info.isDirectory()) {
      res.writeHead(301, { Location: `${PREFIX}${urlPath}/` }).end();
      return;
    }
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream',
      // Entwicklung: immer frisch. --pages: wie GitHub Pages 10 Minuten Cache.
      'Cache-Control': PAGES ? 'max-age=600' : 'no-store',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    notFound(res);
  }
});

server.listen(PORT, LAN ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`Gym Tracker läuft auf http://localhost:${PORT}${PREFIX}/${PAGES ? '  (wie GitHub Pages)' : ''}`);
  if (LAN) {
    for (const list of Object.values(networkInterfaces())) {
      for (const a of list || []) {
        if (a.family === 'IPv4' && !a.internal) console.log(`  im WLAN: http://${a.address}:${PORT}${PREFIX}/`);
      }
    }
  }
  console.log('Beenden mit Strg+C');
});
