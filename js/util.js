// Reine Hilfsfunktionen ohne DOM-Zugriff: IDs, Zahlen, Datum.

// ---------- IDs ----------

export function uid(prefix = '') {
  let hex;
  if (globalThis.crypto?.randomUUID) {
    hex = crypto.randomUUID().replace(/-/g, '');
  } else if (globalThis.crypto?.getRandomValues) {
    hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  } else {
    hex = (Date.now().toString(16) + Math.random().toString(16).slice(2)).padEnd(32, '0');
  }
  return prefix + hex.slice(0, 16);
}

// ---------- Zahlen ----------

/** "22,5" / "22.5" / " 60 " → Zahl; leer oder ungültig → null. */
export function parseNum(value) {
  if (value == null) return null;
  const s = String(value).trim().replace(/\s/g, '').replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100) / 100;
}

const numFmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2, useGrouping: false });
const intFmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const oneFmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });

/** Zahl → "22,5" (ohne Tausenderpunkt, damit sie wieder eingelesen werden kann). Null → "". */
export function formatNum(n) {
  return n == null || Number.isNaN(n) ? '' : numFmt.format(n);
}

/** Große Werte für die Anzeige, z. B. Volumen: 12500 → "12.500". */
export function formatInt(n) {
  return n == null || Number.isNaN(n) ? '–' : intFmt.format(Math.round(n));
}

/** Eine Nachkommastelle, z. B. geschätztes 1RM: 81,333 → "81,3". */
export function formatOne(n) {
  return n == null || Number.isNaN(n) ? '–' : oneFmt.format(n);
}

// ---------- Datum ----------
// Ein Trainingstag wird als lokales Datum "YYYY-MM-DD" gespeichert.

const pad = (n) => String(n).padStart(2, '0');

export function toISODate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayISO() {
  return toISODate(new Date());
}

/** "2026-12-02" → Date (lokal, 00:00 Uhr). */
export function parseISODate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Montag der Woche (00:00 Uhr). */
export function startOfWeek(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = (d.getDay() + 6) % 7; // Mo = 0 … So = 6
  d.setDate(d.getDate() - day);
  return d;
}

const dateLong = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const dateShort = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });
const dateFull = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** "Mi., 2. Dez. 2026" */
export function formatDateLong(iso) {
  return dateLong.format(parseISODate(iso));
}

/** "2. Dez." */
export function formatDateShort(iso) {
  return dateShort.format(parseISODate(iso));
}

/** Zeitstempel → "02.12.2026" */
export function formatTimestamp(ms) {
  return ms ? dateFull.format(new Date(ms)) : '–';
}

/** Dauer → "42 Min." bzw. "1:05 Std." */
export function formatDuration(ms) {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return `${min} Min.`;
  return `${Math.floor(min / 60)}:${pad(min % 60)} Std.`;
}

export function daysBetween(msA, msB) {
  return Math.floor(Math.abs(msB - msA) / 86400000);
}

// ---------- Sonstiges ----------

export function clone(value) {
  return structuredClone(value);
}

/** Sortiert Strings nach deutscher Schreibweise (Ä bei A usw.). */
export const byName = (a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base', numeric: true });
