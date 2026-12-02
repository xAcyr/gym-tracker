// Datensicherung: Export als JSON (Teilen-Dialog oder Download), Import mit Prüfung und
// Migration, Backup-Status (Hinweis nach 14 Tagen) und dauerhafter Speicher.

import { readAll, replaceAll, Meta, Sessions } from './db.js';
import { DATA_VERSION, migrateData } from './migrate.js';
import { APP_VERSION, BACKUP_REMINDER_DAYS } from './config.js';
import { toISODate } from './util.js';

const APP_ID = 'gym-tracker';
const MAX_FILE_BYTES = 50 * 1024 * 1024;

export function isStandalone() {
  return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

// ---------- Export ----------

/**
 * Baut die Backup-Datei. Wird vorab erzeugt (beim Anzeigen der Seite), damit der Tipp auf
 * "Teilen" den Dialog sofort öffnen kann – Safari erlaubt das nur direkt nach einem Tipp.
 */
export async function prepareBackup() {
  const data = await readAll();
  const backup = {
    app: APP_ID,
    dataVersion: DATA_VERSION,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    counts: { exercises: data.exercises.length, templates: data.templates.length, sessions: data.sessions.length },
    exercises: data.exercises,
    templates: data.templates,
    sessions: data.sessions,
  };
  const name = `gym-tracker-backup-${toISODate(new Date())}.json`;
  const file = new File([JSON.stringify(backup, null, 2)], name, { type: 'application/json' });
  return { file, backup };
}

export function canShareFile(file) {
  try {
    return !!(navigator.canShare && navigator.share && navigator.canShare({ files: [file] }));
  } catch {
    return false;
  }
}

export function markBackedUp() {
  return Meta.update({ lastBackupAt: Date.now() });
}

/** Als Datei speichern (Download). */
export async function downloadBackup(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  await markBackedUp();
  return 'downloaded';
}

/**
 * Über den Teilen-Dialog sichern (iPhone: "In Dateien sichern", Android: Drive usw.).
 * Fällt auf Download zurück, wenn Teilen nicht möglich ist.
 * Liefert 'shared' | 'downloaded' | 'cancelled'.
 */
export async function shareBackup(file) {
  if (!canShareFile(file)) return downloadBackup(file);
  try {
    await navigator.share({ files: [file], title: 'Gym-Tracker-Backup' });
  } catch (err) {
    if (err.name === 'AbortError') return 'cancelled';
    if (err.name === 'NotAllowedError') return downloadBackup(file);
    throw err;
  }
  await markBackedUp();
  return 'shared';
}

// ---------- Backup-Status ----------

/**
 * due = true, wenn das letzte Backup älter als 14 Tage ist (oder es nie eins gab,
 * die App aber schon seit 14 Tagen Trainings enthält).
 */
export async function backupStatus() {
  const [meta, sessions] = await Promise.all([Meta.get(), Sessions.all()]);
  const hasData = sessions.some((s) => s.finishedAt != null);
  const reference = meta.lastBackupAt ?? meta.createdAt ?? Date.now();
  const days = Math.floor((Date.now() - reference) / 86400000);
  return {
    lastBackupAt: meta.lastBackupAt ?? null,
    days,
    due: hasData && days >= BACKUP_REMINDER_DAYS,
  };
}

// ---------- Import ----------

const isId = (v) => typeof v === 'string' && v.length > 0;
const isNumOrNull = (v) => v == null || (typeof v === 'number' && Number.isFinite(v));

function validate({ exercises, templates, sessions }) {
  exercises.forEach((e, i) => {
    if (!isId(e?.id) || typeof e.name !== 'string') throw new Error(`Übung Nr. ${i + 1} ist beschädigt.`);
  });
  templates.forEach((t, i) => {
    if (!isId(t?.id) || typeof t.name !== 'string' || !Array.isArray(t.items) || t.items.some((it) => !isId(it?.exerciseId))) {
      throw new Error(`Vorlage Nr. ${i + 1} ist beschädigt.`);
    }
  });
  sessions.forEach((s, i) => {
    const ok = isId(s?.id)
      && /^\d{4}-\d{2}-\d{2}$/.test(s.date)
      && Array.isArray(s.exercises)
      && s.exercises.every((e) => isId(e?.exerciseId) && Array.isArray(e.sets)
        && e.sets.every((x) => x && typeof x === 'object' && isNumOrNull(x.weight) && isNumOrNull(x.reps)));
    if (!ok) throw new Error(`Einheit Nr. ${i + 1} ist beschädigt.`);
  });
}

/** Datei lesen, prüfen und auf das aktuelle Datenformat migrieren (speichert noch nichts). */
export async function readBackupFile(file) {
  if (file.size > MAX_FILE_BYTES) throw new Error('Die Datei ist zu groß für ein Backup.');
  let obj;
  try {
    obj = JSON.parse(await file.text());
  } catch {
    throw new Error('Die Datei ist kein gültiges JSON.');
  }
  if (!obj || typeof obj !== 'object' || obj.app !== APP_ID) {
    throw new Error('Das ist keine Sicherung dieser App.');
  }
  if (!Number.isInteger(obj.dataVersion) || obj.dataVersion < 1) {
    throw new Error('Die Datenformat-Version der Sicherung ist unbekannt.');
  }
  for (const key of ['exercises', 'templates', 'sessions']) {
    if (!Array.isArray(obj[key])) throw new Error(`Der Abschnitt „${key}“ fehlt in der Sicherung.`);
  }
  const data = migrateData({ exercises: obj.exercises, templates: obj.templates, sessions: obj.sessions, meta: {} }, obj.dataVersion);
  validate(data);
  return {
    data,
    exportedAt: Date.parse(obj.exportedAt) || null,
    fromVersion: obj.dataVersion,
    counts: { exercises: data.exercises.length, templates: data.templates.length, sessions: data.sessions.length },
  };
}

/**
 * Ersetzt ALLE Daten durch das Backup (eine Transaktion – bei einem Fehler bleibt alles beim Alten).
 * Liefert den vorherigen Stand, damit der Import rückgängig gemacht werden kann.
 */
export async function importBackup(parsed) {
  const previous = await readAll();
  const meta = previous.meta;
  await replaceAll({
    exercises: parsed.data.exercises,
    templates: parsed.data.templates,
    sessions: parsed.data.sessions,
    meta: { ...meta, dataVersion: DATA_VERSION, lastBackupAt: parsed.exportedAt ?? meta.lastBackupAt },
  });
  return previous;
}

export function restore(previous) {
  return replaceAll(previous);
}

// ---------- Dauerhafter Speicher ----------

/**
 * Bittet den Browser, die Daten nicht automatisch zu löschen.
 * Fragt beim ersten Start und noch einmal beim ersten Start als installierte App –
 * oder jederzeit mit force (Button in den Einstellungen).
 */
export async function requestPersistence({ force = false } = {}) {
  if (!navigator.storage?.persist) return null;
  if (await navigator.storage.persisted()) return true;
  const meta = await Meta.get();
  const standalone = isStandalone();
  const shouldAsk = force || !meta.persistAsked || (standalone && !meta.persistAskedStandalone);
  if (!shouldAsk) return false;
  const granted = await navigator.storage.persist();
  await Meta.update({ persistAsked: Date.now(), ...(standalone ? { persistAskedStandalone: Date.now() } : {}) });
  return granted;
}
