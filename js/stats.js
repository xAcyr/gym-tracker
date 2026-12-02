// Auswertungen ohne DOM: letzte Leistung, Vorbelegung, Kennzahlen, Bestwerte, Trends.
// Gezählt werden nur ABGEHAKTE Sätze mit mindestens 1 Wiederholung.

import { formatNum, formatOne, formatInt, parseISODate } from './util.js';

export const isFinished = (session) => session.finishedAt != null;

/** Chronologische Reihenfolge: Datum, dann Startzeit. */
export function compareSessions(a, b) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return (a.startedAt || 0) - (b.startedAt || 0);
}

export const hasValue = (set) => set.weight != null || set.reps != null;

/** Die "zählenden" Sätze einer Übung: abgehakte – oder, falls keiner abgehakt ist, alle mit Werten. */
export function relevantSets(sets) {
  const done = sets.filter((s) => s.done && hasValue(s));
  return done.length ? done : sets.filter(hasValue);
}

/**
 * Letzte abgeschlossene Einheit VOR `current`, in der die Übung Werte hat – egal aus welcher Vorlage.
 * sessionsAsc: alle Einheiten, chronologisch sortiert.
 * Liefert { session, sets } oder null.
 */
export function lastPerformance(exerciseId, sessionsAsc, current = null) {
  for (let i = sessionsAsc.length - 1; i >= 0; i--) {
    const s = sessionsAsc[i];
    if (!isFinished(s)) continue;
    if (current && (s.id === current.id || compareSessions(s, current) >= 0)) continue;
    const entry = s.exercises.find((e) => e.exerciseId === exerciseId);
    if (!entry) continue;
    const sets = relevantSets(entry.sets);
    if (sets.length) return { session: s, sets };
  }
  return null;
}

/** Startwerte für eine Übung: die Sätze vom letzten Mal (nicht abgehakt) oder leere Sätze. */
export function prefillSets(exerciseId, sessionsAsc, defaultCount, current = null) {
  const last = lastPerformance(exerciseId, sessionsAsc, current);
  if (last) return last.sets.map((s) => ({ weight: s.weight, reps: s.reps, done: false }));
  return Array.from({ length: Math.max(1, defaultCount) }, () => ({ weight: null, reps: null, done: false }));
}

// ---------- Kennzahlen pro Übung und Einheit ----------

/** Geschätztes 1RM nach Epley: Gewicht × (1 + Wdh. / 30). */
export const epley = (weight, reps) => weight * (1 + reps / 30);

const countedSets = (sets) => sets.filter((s) => s.done && s.reps != null && s.reps > 0);
const isWeightedSet = (s) => s.weight != null && s.weight > 0;

/**
 * Kennzahlen eines Übungs-Eintrags (oder null, wenn kein Satz zählt):
 *   heaviest/heaviestSet  schwerster Satz (bei Gleichstand der mit mehr Wdh.)
 *   e1rm/e1rmSet          bestes geschätztes 1RM
 *   volume                Summe Gewicht × Wdh.
 *   maxReps / totalReps   für Übungen ohne Gewicht
 */
export function entryMetrics(sets) {
  const counted = countedSets(sets);
  if (!counted.length) return null;
  const m = {
    sets: counted.length,
    maxReps: Math.max(...counted.map((s) => s.reps)),
    totalReps: counted.reduce((n, s) => n + s.reps, 0),
    heaviest: null, heaviestSet: null, e1rm: null, e1rmSet: null, volume: null,
  };
  const weighted = counted.filter(isWeightedSet);
  if (weighted.length) {
    m.heaviestSet = weighted.reduce((a, b) => (b.weight > a.weight || (b.weight === a.weight && b.reps > a.reps) ? b : a));
    m.heaviest = m.heaviestSet.weight;
    m.e1rmSet = weighted.reduce((a, b) => (epley(b.weight, b.reps) > epley(a.weight, a.reps) ? b : a));
    m.e1rm = epley(m.e1rmSet.weight, m.e1rmSet.reps);
    m.volume = weighted.reduce((n, s) => n + s.weight * s.reps, 0);
  }
  return m;
}

/** Zeitreihe einer Übung: ein Punkt pro abgeschlossener Einheit. [{ session, date, ts, m }] */
export function exerciseSeries(exerciseId, sessionsAsc) {
  const out = [];
  for (const s of sessionsAsc) {
    if (!isFinished(s)) continue;
    const entry = s.exercises.find((e) => e.exerciseId === exerciseId);
    if (!entry) continue;
    const m = entryMetrics(entry.sets);
    if (m) out.push({ session: s, date: s.date, ts: parseISODate(s.date).getTime(), m });
  }
  return out;
}

/** Übung mit Gewicht? (Sonst zeigen Diagramme Wiederholungen.) */
export const isWeightedSeries = (series) => series.some((p) => p.m.heaviest != null);

const kg = (v) => `${formatNum(Math.round(v * 10) / 10)} kg`;

export const METRICS = {
  heaviest: {
    label: 'Schwerster Satz', unit: 'kg',
    value: (m) => m.heaviest,
    format: (v) => kg(v),
    detail: (m) => formatSet(m.heaviestSet),
  },
  e1rm: {
    label: '1RM geschätzt', unit: 'kg',
    value: (m) => m.e1rm,
    format: (v) => `${formatOne(v)} kg`,
    detail: (m) => `aus ${formatSet(m.e1rmSet)}`,
  },
  volume: {
    label: 'Volumen', unit: 'kg',
    value: (m) => m.volume,
    format: (v) => `${formatInt(v)} kg`,
    detail: (m) => `${m.sets} ${m.sets === 1 ? 'Satz' : 'Sätze'}`,
  },
  maxReps: {
    label: 'Meiste Wdh.', unit: 'Wdh.',
    value: (m) => m.maxReps,
    format: (v) => `${formatNum(v)} Wdh.`,
    detail: (m) => `${m.sets} ${m.sets === 1 ? 'Satz' : 'Sätze'}`,
  },
  totalReps: {
    label: 'Wdh. gesamt', unit: 'Wdh.',
    value: (m) => m.totalReps,
    format: (v) => `${formatNum(v)} Wdh.`,
    detail: (m) => `${m.sets} ${m.sets === 1 ? 'Satz' : 'Sätze'}`,
  },
};

export const WEIGHTED_METRICS = ['heaviest', 'e1rm', 'volume'];
export const BODYWEIGHT_METRICS = ['maxReps', 'totalReps'];

/** Bester Punkt einer Reihe für eine Kennzahl. */
export function bestPoint(series, metricKey) {
  const value = METRICS[metricKey].value;
  let best = null;
  for (const p of series) {
    const v = value(p.m);
    if (v != null && (!best || v > value(best.m))) best = p;
  }
  return best;
}

/**
 * Veränderung innerhalb der Punkte (z. B. im gewählten Zeitraum):
 * Mittel der letzten 2 gegen Mittel der ersten 2. Braucht mindestens 3 Punkte.
 */
export function trend(points, metricKey) {
  const values = points.map((p) => METRICS[metricKey].value(p.m)).filter((v) => v != null);
  if (values.length < 3) return null;
  const n = Math.min(2, Math.floor(values.length / 2));
  const avg = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const first = avg(values.slice(0, n));
  const last = avg(values.slice(-n));
  if (!first) return null;
  const pct = ((last - first) / first) * 100;
  return { pct, dir: pct > 1 ? 'up' : pct < -1 ? 'down' : 'flat' };
}

// ---------- Bestwerte (für die Markierung im Training) ----------

const emptyBests = () => ({ count: 0, heaviest: null, e1rm: null, maxReps: null });

/** Bisherige Höchstwerte um die Kennzahlen einer weiteren Einheit ergänzen. */
function addToBests(bests, m) {
  bests.count += 1;
  bests.maxReps = Math.max(bests.maxReps ?? 0, m.maxReps);
  if (m.heaviest != null) bests.heaviest = Math.max(bests.heaviest ?? 0, m.heaviest);
  if (m.e1rm != null) bests.e1rm = Math.max(bests.e1rm ?? 0, m.e1rm);
}

/** Bisherige Höchstwerte aus abgeschlossenen Einheiten VOR `current`. */
export function bestsBefore(exerciseId, sessionsAsc, current) {
  const prev = emptyBests();
  for (const s of sessionsAsc) {
    if (!isFinished(s) || s.id === current.id || compareSessions(s, current) >= 0) continue;
    const entry = s.exercises.find((e) => e.exerciseId === exerciseId);
    const m = entry && entryMetrics(entry.sets);
    if (m) addToBests(prev, m);
  }
  return prev;
}

/**
 * Welche Rekorde stellen diese Sätze gegenüber `prev` auf?
 * Mit Gewicht: höchstes Gewicht und/oder bestes 1RM. Ohne Gewicht: meiste Wiederholungen.
 * Beim allerersten Mal einer Übung gibt es keine Rekorde (nichts zum Vergleichen).
 * Liefert { weight, e1rm, reps } – jeweils { index, set, value, previous } oder null.
 */
export function findRecords(sets, prev) {
  const out = { weight: null, e1rm: null, reps: null };
  if (!prev || prev.count === 0) return out;
  const eps = 1e-9;
  const counted = sets.map((set, index) => ({ set, index })).filter(({ set }) => set.done && set.reps != null && set.reps > 0);
  const weighted = counted.filter(({ set }) => isWeightedSet(set));

  if (weighted.length) {
    // gleiche Regel wie entryMetrics: schwerster Satz, bei Gleichstand der mit mehr Wdh.
    const top = weighted.reduce((a, b) => (b.set.weight > a.set.weight || (b.set.weight === a.set.weight && b.set.reps > a.set.reps) ? b : a));
    if (prev.heaviest != null && top.set.weight > prev.heaviest + eps) {
      out.weight = { ...top, value: top.set.weight, previous: prev.heaviest };
    }
    const e1 = (x) => epley(x.set.weight, x.set.reps);
    const topE = weighted.reduce((a, b) => (e1(b) > e1(a) ? b : a));
    if (prev.e1rm != null && e1(topE) > prev.e1rm + eps) {
      out.e1rm = { ...topE, value: e1(topE), previous: prev.e1rm };
    }
  } else if (counted.length) {
    const top = counted.reduce((a, b) => (b.set.reps > a.set.reps ? b : a));
    if (prev.maxReps != null && top.set.reps > prev.maxReps) {
      out.reps = { ...top, value: top.set.reps, previous: prev.maxReps };
    }
  }
  return out;
}

/** Indizes der Rekord-Sätze (für die Sterne an den Sätzen). */
export function prSetIndexes(sets, prev) {
  const r = findRecords(sets, prev);
  return new Set([r.weight, r.e1rm, r.reps].filter(Boolean).map((x) => x.index));
}

/**
 * Der aussagekräftigste Rekord einer Übung (für Zusammenfassung und Verlauf):
 * höheres Gewicht vor besserem 1RM; ohne Gewicht mehr Wiederholungen. Oder null.
 * { kind: 'weight' | 'e1rm' | 'reps', set, value, previous, delta, indexes }
 */
export function entryRecord(sets, prev) {
  const r = findRecords(sets, prev);
  const main = r.weight ? { kind: 'weight', ...r.weight } : r.e1rm ? { kind: 'e1rm', ...r.e1rm } : r.reps ? { kind: 'reps', ...r.reps } : null;
  if (!main) return null;
  return {
    kind: main.kind,
    set: main.set,
    value: main.value,
    previous: main.previous,
    delta: main.value - main.previous,
    indexes: new Set([r.weight, r.e1rm, r.reps].filter(Boolean).map((x) => x.index)),
  };
}

/** Rekorde einer Einheit gegenüber allen früheren: [{ exerciseId, record }]. */
export function sessionRecords(session, sessionsAsc) {
  return session.exercises
    .map((e) => ({ exerciseId: e.exerciseId, record: entryRecord(e.sets, bestsBefore(e.exerciseId, sessionsAsc, session)) }))
    .filter((x) => x.record);
}

/**
 * Rekorde für den ganzen Verlauf in einem Durchgang (chronologisch, jeweils gegenüber allen
 * früheren Einheiten). Liefert Map(sessionId → [{ exerciseId, record }]) – nur Einheiten mit Rekord.
 */
export function recordsBySession(sessionsAsc) {
  const bests = new Map();
  const out = new Map();
  for (const s of sessionsAsc) {
    if (!isFinished(s)) continue;
    const found = [];
    const metrics = [];
    for (const e of s.exercises) {
      const prev = bests.get(e.exerciseId) || emptyBests();
      const record = entryRecord(e.sets, prev);
      if (record) found.push({ exerciseId: e.exerciseId, record });
      const m = entryMetrics(e.sets);
      if (m) metrics.push([e.exerciseId, m]);
    }
    // erst nach der Einheit übernehmen (zwei Einträge derselben Übung zählen nicht gegeneinander)
    for (const [id, m] of metrics) {
      if (!bests.has(id)) bests.set(id, emptyBests());
      addToBests(bests.get(id), m);
    }
    if (found.length) out.set(s.id, found);
  }
  return out;
}

/**
 * Text für einen Rekord:
 *   weight → { title: 'Höchstes Gewicht', value: '77,5 kg × 5', delta: '+5 kg', previous: 'vorher 72,5 kg' }
 *   e1rm   → { title: '1RM geschätzt', value: '≈ 90,4 kg (67,5 × 10)', delta: '+4,9 kg', previous: 'vorher 85,5 kg' }
 *   reps   → { title: 'Meiste Wiederholungen', value: '13 Wdh.', delta: '+1 Wdh.', previous: 'vorher 12' }
 */
export function formatRecord(record) {
  if (record.kind === 'weight') {
    return {
      title: 'Höchstes Gewicht',
      value: `${formatNum(record.value)} kg × ${formatNum(record.set.reps)}`,
      delta: `+${formatNum(record.delta)} kg`,
      previous: `vorher ${formatNum(record.previous)} kg`,
    };
  }
  if (record.kind === 'e1rm') {
    // sehr kleine Verbesserungen nicht als "+0 kg" anzeigen
    const delta = record.delta < 0.05
      ? record.delta.toLocaleString('de-DE', { maximumFractionDigits: 2 })
      : formatOne(record.delta);
    return {
      title: '1RM geschätzt',
      value: `≈ ${formatOne(record.value)} kg (${formatSet(record.set)})`,
      delta: `+${delta} kg`,
      previous: `vorher ${formatOne(record.previous)} kg`,
    };
  }
  return {
    title: 'Meiste Wiederholungen',
    value: `${formatNum(record.value)} Wdh.`,
    delta: `+${formatNum(record.delta)} Wdh.`,
    previous: `vorher ${formatNum(record.previous)}`,
  };
}

/** Anzahl abgehakter Sätze einer Einheit. */
export function countDoneSets(session) {
  return session.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);
}

/** Volumen einer Einheit: Summe Gewicht × Wdh. aller abgehakten Sätze mit Gewicht. */
export function sessionVolume(session) {
  let total = 0;
  for (const e of session.exercises) {
    for (const s of e.sets) if (s.done && s.weight != null && s.reps != null) total += s.weight * s.reps;
  }
  return total;
}

/** Ein einzelner Satz kurz: "72,5 × 5", "12 Wdh." (Körpergewicht), "60 kg" (ohne Wdh.). */
export function formatSet(set) {
  if (set.weight == null) return set.reps == null ? '–' : `${formatNum(set.reps)} Wdh.`;
  if (set.reps == null) return `${formatNum(set.weight)} kg`;
  return `${formatNum(set.weight)} × ${formatNum(set.reps)}`;
}

/**
 * Kurzform für Sätze:
 *   gleiche Sätze        → "3 × 8 à 60 kg"
 *   gleiches Gewicht     → "60 kg × 8 / 8 / 7"
 *   Körpergewicht        → "3 × 10 (Körpergewicht)" bzw. "10 / 9 / 8 Wdh. (Körpergewicht)"
 *   gemischt             → "60×8 · 62,5×8 · 65×6"
 */
export function formatSets(sets) {
  if (!sets.length) return '';
  const reps = (r) => (r == null ? '–' : formatNum(r));
  const first = sets[0];
  const sameWeight = sets.every((s) => s.weight === first.weight);
  const sameReps = sets.every((s) => s.reps === first.reps);

  if (sameWeight && first.weight == null) {
    return sameReps
      ? `${sets.length} × ${reps(first.reps)} (Körpergewicht)`
      : `${sets.map((s) => reps(s.reps)).join(' / ')} Wdh. (Körpergewicht)`;
  }
  if (sameWeight) {
    if (sameReps) {
      return first.reps == null
        ? `${sets.length} Sätze à ${formatNum(first.weight)} kg`
        : `${sets.length} × ${reps(first.reps)} à ${formatNum(first.weight)} kg`;
    }
    return `${formatNum(first.weight)} kg × ${sets.map((s) => reps(s.reps)).join(' / ')}`;
  }
  return sets.map((s) => `${s.weight == null ? 'KG' : formatNum(s.weight)}×${reps(s.reps)}`).join(' · ');
}
