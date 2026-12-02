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

/** Bisherige Höchstwerte aus abgeschlossenen Einheiten VOR `current`. */
export function bestsBefore(exerciseId, sessionsAsc, current) {
  const prev = { count: 0, heaviest: null, e1rm: null, maxReps: null };
  for (const s of sessionsAsc) {
    if (!isFinished(s) || s.id === current.id || compareSessions(s, current) >= 0) continue;
    const entry = s.exercises.find((e) => e.exerciseId === exerciseId);
    const m = entry && entryMetrics(entry.sets);
    if (!m) continue;
    prev.count += 1;
    prev.maxReps = Math.max(prev.maxReps ?? 0, m.maxReps);
    if (m.heaviest != null) prev.heaviest = Math.max(prev.heaviest ?? 0, m.heaviest);
    if (m.e1rm != null) prev.e1rm = Math.max(prev.e1rm ?? 0, m.e1rm);
  }
  return prev;
}

/**
 * Welche Sätze (Index) sind neue Bestwerte gegenüber `prev`?
 * Mit Gewicht: schwerster Satz und/oder bestes 1RM. Ohne Gewicht: meiste Wiederholungen.
 * Beim allerersten Mal wird nichts markiert.
 */
export function prSetIndexes(sets, prev) {
  const marks = new Set();
  if (!prev || prev.count === 0) return marks;
  const eps = 1e-9;
  const counted = sets.map((s, i) => ({ s, i })).filter(({ s }) => s.done && s.reps != null && s.reps > 0);
  const weighted = counted.filter(({ s }) => isWeightedSet(s));
  if (weighted.length) {
    const top = weighted.reduce((a, b) => (b.s.weight > a.s.weight ? b : a));
    if (prev.heaviest != null && top.s.weight > prev.heaviest + eps) marks.add(top.i);
    const topE = weighted.reduce((a, b) => (epley(b.s.weight, b.s.reps) > epley(a.s.weight, a.s.reps) ? b : a));
    if (prev.e1rm != null && epley(topE.s.weight, topE.s.reps) > prev.e1rm + eps) marks.add(topE.i);
  } else if (counted.length) {
    const top = counted.reduce((a, b) => (b.s.reps > a.s.reps ? b : a));
    if (prev.maxReps != null && top.s.reps > prev.maxReps) marks.add(top.i);
  }
  return marks;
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
