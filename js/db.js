// Speicherschicht: der einzige Ort, an dem die App IndexedDB anfasst.
// Der Rest der App benutzt nur die exportierten Funktionen unten.

const DB_NAME = 'gymtracker';
// Version des IndexedDB-Schemas (Stores und Indizes).
// Nicht verwechseln mit DATA_VERSION in migrate.js (Format der gespeicherten Objekte).
const DB_VERSION = 1;

export const STORES = ['exercises', 'templates', 'sessions', 'meta'];
const META_KEY = 'app';

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) {
      reject(new Error('Dieser Browser unterstützt kein IndexedDB.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = req.result;
      if (event.oldVersion < 1) {
        db.createObjectStore('exercises', { keyPath: 'id' });
        db.createObjectStore('templates', { keyPath: 'id' });
        const sessions = db.createObjectStore('sessions', { keyPath: 'id' });
        sessions.createIndex('date', 'date');
        db.createObjectStore('meta', { keyPath: 'key' });
      }
      // Spätere Schema-Änderungen: if (event.oldVersion < 2) { … }
    };

    req.onsuccess = () => {
      const db = req.result;
      // Öffnet ein neuerer App-Stand die Datenbank in einem anderen Tab, diese Verbindung freigeben.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Die Datenbank ist in einem anderen Tab geöffnet. Bitte andere Tabs der App schließen.'));
  });
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}

/**
 * Führt eine Transaktion aus. `work(stores)` stellt Anfragen; der Rückgabewert
 * (z. B. eine IDBRequest) wird nach erfolgreichem Abschluss der Transaktion geliefert.
 * So ist ein Schreibvorgang erst "fertig", wenn er wirklich gespeichert ist.
 */
async function transaction(storeNames, mode, work) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    const stores = Object.fromEntries(storeNames.map((n) => [n, tx.objectStore(n)]));
    let out;
    try {
      out = work(stores, tx);
    } catch (err) {
      tx.abort();
      reject(err);
      return;
    }
    tx.oncomplete = () => resolve(out instanceof IDBRequest ? out.result : out);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Speichern abgebrochen.'));
  });
}

function makeCollection(name) {
  return {
    get: (id) => transaction([name], 'readonly', (s) => s[name].get(id)),
    all: () => transaction([name], 'readonly', (s) => s[name].getAll()),
    put: (obj) => transaction([name], 'readwrite', (s) => { s[name].put(obj); return obj; }),
    putMany: (list) => transaction([name], 'readwrite', (s) => { list.forEach((o) => s[name].put(o)); return list; }),
    delete: (id) => transaction([name], 'readwrite', (s) => { s[name].delete(id); }),
    deleteMany: (ids) => transaction([name], 'readwrite', (s) => { ids.forEach((id) => s[name].delete(id)); }),
    count: () => transaction([name], 'readonly', (s) => s[name].count()),
  };
}

/** Übungsbibliothek: { id, name, note } */
export const Exercises = makeCollection('exercises');

/** Trainingsvorlagen: { id, name, items: [{ exerciseId, sets }] } */
export const Templates = makeCollection('templates');

/** Trainingseinheiten (Protokoll), siehe migrate.js für das Format. */
export const Sessions = {
  ...makeCollection('sessions'),
  /** Alle Einheiten, älteste zuerst (Datum, dann Startzeit). */
  async allSorted() {
    const list = await transaction(['sessions'], 'readonly', (s) => s.sessions.getAll());
    return list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.startedAt || 0) - (b.startedAt || 0)));
  },
};

/** App-Zustand: { key, dataVersion, lastBackupAt, persistAsked, … } */
export const Meta = {
  async get() {
    const m = await transaction(['meta'], 'readonly', (s) => s.meta.get(META_KEY));
    return m || { key: META_KEY };
  },
  /** Liest, ändert und schreibt in einer Transaktion (keine verlorenen Updates). */
  update(patch) {
    return transaction(['meta'], 'readwrite', (s) => {
      const out = {};
      const req = s.meta.get(META_KEY);
      req.onsuccess = () => {
        const next = { ...(req.result || { key: META_KEY }), ...patch, key: META_KEY };
        s.meta.put(next);
        Object.assign(out, next);
      };
      return out;
    });
  },
};

/** Liest alle Daten auf einmal (für Export und Migration). */
export function readAll() {
  return transaction(STORES, 'readonly', (s) => {
    const out = {};
    const reqs = {
      exercises: s.exercises.getAll(),
      templates: s.templates.getAll(),
      sessions: s.sessions.getAll(),
      meta: s.meta.get(META_KEY),
    };
    for (const [k, r] of Object.entries(reqs)) r.onsuccess = () => { out[k] = r.result; };
    return out;
  }).then((d) => ({ ...d, meta: d.meta || { key: META_KEY } }));
}

/**
 * Ersetzt ALLE Daten in einer einzigen Transaktion.
 * Schlägt etwas fehl, bleibt der alte Stand vollständig erhalten.
 */
export function replaceAll({ exercises = [], templates = [], sessions = [], meta = {} }) {
  return transaction(STORES, 'readwrite', (s) => {
    STORES.forEach((n) => s[n].clear());
    exercises.forEach((o) => s.exercises.put(o));
    templates.forEach((o) => s.templates.put(o));
    sessions.forEach((o) => s.sessions.put(o));
    s.meta.put({ ...meta, key: META_KEY });
  });
}

/** Mehrere Stores in einer Transaktion ändern, z. B. Demo-Daten anlegen oder löschen. */
export function batch({ put = {}, del = {} }) {
  const names = [...new Set([...Object.keys(put), ...Object.keys(del)])];
  return transaction(names, 'readwrite', (s) => {
    for (const [n, list] of Object.entries(del)) list.forEach((id) => s[n].delete(id));
    for (const [n, list] of Object.entries(put)) list.forEach((o) => s[n].put(o));
  });
}
