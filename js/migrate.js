// Versionierung des Datenformats.
//
// Format Version 1:
//   exercise: { id, name, note, createdAt, demo? }
//   template: { id, name, items: [{ exerciseId, sets }], createdAt, updatedAt, demo? }
//   session:  { id, date: "YYYY-MM-DD", templateId, templateName (Kopie, falls die Vorlage gelöscht wird),
//               note, startedAt, finishedAt (null = läuft),
//               startOrder: [exerciseId…] (Übungsliste beim Start, für "Änderungen in Vorlage übernehmen?"),
//               exercises: [{ exerciseId, note, sets: [{ weight|null, reps|null, done }] }], demo? }
//   meta:     { key: "app", dataVersion, lastBackupAt, persistAsked, … }
//   Eine laufende Einheit erkennt man an finishedAt === null (es gibt höchstens eine).
//
// Ändert sich das Format, DATA_VERSION erhöhen und unten eine Migration ergänzen.
// Dieselben Migrationen laufen für gespeicherte Daten (beim Start) und für importierte Backups.

import { readAll, replaceAll, Meta } from './db.js';

export const DATA_VERSION = 1;

// Schlüssel = Zielversion. Jede Funktion bekommt den Datenstand der Vorversion
// ({ exercises, templates, sessions, meta }) und gibt den neuen Stand zurück.
const MIGRATIONS = {
  // 2: (data) => { data.sessions.forEach((s) => { s.bodyweight ??= null; }); return data; },
};

/** Bringt einen Datenstand (aus der DB oder einem Import) auf DATA_VERSION. */
export function migrateData(data, fromVersion) {
  let version = fromVersion ?? 1;
  if (version > DATA_VERSION) {
    throw new Error(`Die Daten stammen aus einer neueren App-Version (Format ${version}). Bitte die App aktualisieren.`);
  }
  let out = data;
  while (version < DATA_VERSION) {
    const step = MIGRATIONS[version + 1];
    if (!step) throw new Error(`Keine Migration von Format ${version} auf ${version + 1} vorhanden.`);
    out = step(out);
    version += 1;
  }
  out.meta = { ...(out.meta || {}), dataVersion: DATA_VERSION };
  return out;
}

/** Beim App-Start: gespeicherte Daten prüfen und falls nötig migrieren. */
export async function migrateStored() {
  const meta = await Meta.get();
  if (meta.dataVersion == null) {
    // Erster Start: Formatversion festhalten.
    await Meta.update({ dataVersion: DATA_VERSION, createdAt: Date.now() });
    return { firstRun: true };
  }
  if (meta.dataVersion === DATA_VERSION) return { firstRun: false };

  const data = await readAll();
  const migrated = migrateData(data, meta.dataVersion);
  await replaceAll(migrated);
  return { firstRun: false, migratedFrom: meta.dataVersion };
}
