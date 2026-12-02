// Erzeugt die App-Icons (PNG) ohne Abhängigkeiten: node tools/make-icons.mjs
// Motiv: schräge Hantel auf blauem Verlauf. Kanten werden per Distanzfeld geglättet.

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons');
mkdirSync(OUT, { recursive: true });

// ---------- Geometrie (Koordinaten -1 … 1) ----------

function sdRoundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

// Hantel entlang der x-Achse: Stange, zwei große und zwei kleine Scheiben.
const PARTS = [
  [0, 0, 0.64, 0.055, 0.05],
  [-0.355, 0, 0.075, 0.37, 0.065], [0.355, 0, 0.075, 0.37, 0.065],
  [-0.515, 0, 0.06, 0.26, 0.05], [0.515, 0, 0.06, 0.26, 0.05],
];

function sdDumbbell(x, y, scale, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const lx = (x * c + y * s) / scale;
  const ly = (-x * s + y * c) / scale;
  let d = Infinity;
  for (const [cx, cy, hw, hh, r] of PARTS) d = Math.min(d, sdRoundRect(lx, ly, cx, cy, hw, hh, r));
  return d * scale;
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const mix = (a, b, t) => a + (b - a) * t;

// Verlauf oben links → unten rechts
const C1 = [92, 152, 255];
const C2 = [33, 84, 214];

function render(size, { rounded, scale }) {
  const px = 2 / size; // Breite eines Pixels in Icon-Koordinaten
  const data = Buffer.alloc(size * size * 4);
  const angle = -Math.PI / 4; // 45° schräg
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) / size) * 2 - 1;
      const y = ((j + 0.5) / size) * 2 - 1;

      const t = clamp01((x + y + 2) / 4);
      let r = mix(C1[0], C2[0], t), g = mix(C1[1], C2[1], t), b = mix(C1[2], C2[2], t);

      const bgAlpha = rounded ? clamp01(0.5 - sdRoundRect(x, y, 0, 0, 1, 1, 0.44) / px) : 1;

      // leichter Schatten unter der Hantel
      const shadow = clamp01(0.5 - (sdDumbbell(x - 0.02, y - 0.035, scale, angle) - 0.02) / (px * 6)) * 0.22;
      r *= 1 - shadow; g *= 1 - shadow; b *= 1 - shadow;

      const fg = clamp01(0.5 - sdDumbbell(x, y, scale, angle) / px);
      r = mix(r, 255, fg); g = mix(g, 255, fg); b = mix(b, 255, fg);

      const o = (j * size + i) * 4;
      data[o] = Math.round(r);
      data[o + 1] = Math.round(g);
      data[o + 2] = Math.round(b);
      data[o + 3] = Math.round(bgAlpha * 255);
    }
  }
  return encodePNG(size, size, data);
}

// ---------- PNG schreiben ----------

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePNG(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // Bit-Tiefe
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0; // Filter: keiner
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- Ausgabe ----------

const ICONS = [
  // "any": abgerundetes Quadrat mit Transparenz
  { file: 'icon-192.png', size: 192, rounded: true, scale: 1.12 },
  { file: 'icon-512.png', size: 512, rounded: true, scale: 1.12 },
  // "maskable": vollflächig, Motiv innerhalb der sicheren Zone (Kreis mit 80 % Durchmesser)
  { file: 'icon-maskable-512.png', size: 512, rounded: false, scale: 0.95 },
  // iOS rundet selbst ab und mag keine Transparenz
  { file: 'apple-touch-icon.png', size: 180, rounded: false, scale: 1.12 },
];

for (const ic of ICONS) {
  const png = render(ic.size, ic);
  writeFileSync(join(OUT, ic.file), png);
  console.log(`${ic.file}  ${ic.size}×${ic.size}  ${(png.length / 1024).toFixed(1)} KB`);
}
