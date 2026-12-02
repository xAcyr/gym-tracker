// Fortschritt – Übersicht: Einheiten pro Woche (Säulen) und je Übung Bestwert + Trend.
// Der Zeitraumfilter oben gilt für alles darunter (Diagramm und Trends);
// der Bestwert ist ausdrücklich der beste Wert insgesamt.

import { h, icon, emptyState, segmented } from '../ui.js';
import { Sessions, Exercises } from '../db.js';
import {
  isFinished, exerciseSeries, isWeightedSeries, bestPoint, trend, METRICS,
} from '../stats.js';
import { startOfWeek, addDays, parseISODate, toISODate, formatDateShort, formatNum } from '../util.js';
import { barChart } from '../charts.js';
import { refresh } from '../router.js';

// ---------- Zeitraum (gemeinsam für Übersicht und Übungs-Diagramm) ----------

export const RANGES = [
  { value: '4w', label: '4 Wo.', days: 28, text: 'in den letzten 4 Wochen' },
  { value: '3m', label: '3 Mon.', days: 91, text: 'in den letzten 3 Monaten' },
  { value: '1y', label: '1 Jahr', days: 365, text: 'im letzten Jahr' },
  { value: 'all', label: 'Alles', days: null, text: 'insgesamt' },
];

export function getRange() {
  const v = localStorage.getItem('gym.range');
  return RANGES.find((r) => r.value === v) || RANGES[1];
}

export function rangeFilter(onChange) {
  return segmented(RANGES.map((r) => ({ label: r.label, value: r.value })), getRange().value, (v) => {
    localStorage.setItem('gym.range', v);
    onChange?.(v);
  });
}

/** Beginn des Zeitraums (Mitternacht) als Zeitstempel, oder null für "Alles". */
export function rangeStart(range = getRange()) {
  if (!range.days) return null;
  const now = new Date();
  return addDays(new Date(now.getFullYear(), now.getMonth(), now.getDate()), -(range.days - 1)).getTime();
}

export function trendChip(t) {
  if (!t) return h('span', { class: 'trend none', title: 'Zu wenig Daten für einen Trend', text: '–' });
  const rounded = Math.round(t.pct);
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '±';
  const label = t.dir === 'up' ? 'steigend' : t.dir === 'down' ? 'fallend' : 'gleichbleibend';
  return h('span', { class: `trend ${t.dir}`, 'aria-label': `Trend ${label}, ${sign}${Math.abs(rounded)} Prozent` },
    icon(t.dir === 'up' ? 'up' : t.dir === 'down' ? 'down' : 'flat'),
    h('span', { text: `${sign}${Math.abs(rounded)} %` }));
}

const weekLabel = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'numeric' });

export async function render() {
  const [sessionsAsc, exercises] = await Promise.all([Sessions.allSorted(), Exercises.all()]);
  const finished = sessionsAsc.filter(isFinished);
  const range = getRange();
  const start = rangeStart(range);

  if (!finished.length) {
    return {
      title: 'Fortschritt',
      content: emptyState({ iconName: 'chart', title: 'Noch keine Daten', text: 'Nach deinen ersten Trainings siehst du hier Diagramme, Bestwerte und Trends. Zum Ausprobieren kannst du in den Einstellungen Demo-Daten laden.' }),
    };
  }

  // ---------- Einheiten pro Woche ----------
  const inRange = finished.filter((s) => start == null || parseISODate(s.date).getTime() >= start);
  const firstWeek = startOfWeek(start != null ? new Date(start) : parseISODate(finished[0].date));
  const thisWeek = startOfWeek(new Date());
  const weeks = [];
  for (let w = firstWeek; w <= thisWeek; w = addDays(w, 7)) weeks.push(w);
  const counts = new Map(weeks.map((w) => [toISODate(w), 0]));
  for (const s of inRange) {
    const key = toISODate(startOfWeek(parseISODate(s.date)));
    if (counts.has(key)) counts.set(key, counts.get(key) + 1);
  }
  const values = weeks.map((w) => counts.get(toISODate(w)));
  const avg = inRange.length / weeks.length;
  const currentIdx = weeks.length - 1;

  const barCanvas = h('canvas', { role: 'img', 'aria-label': `Säulendiagramm: Einheiten pro Woche ${range.text}` });
  const weekTable = h('details', { class: 'table-view' },
    h('summary', { text: 'Werte als Tabelle' }),
    h('table', {},
      h('thead', {}, h('tr', {}, h('th', { text: 'Woche ab' }), h('th', { text: 'Einheiten' }))),
      h('tbody', {}, [...weeks].reverse().map((w) => h('tr', {},
        h('td', { text: formatDateShort(toISODate(w)) + (toISODate(w) === toISODate(thisWeek) ? ' (laufend)' : '') }),
        h('td', { text: String(counts.get(toISODate(w))) }))))));

  // ---------- Übungen: Bestwert gesamt + Trend im Zeitraum ----------
  const exMap = new Map(exercises.map((e) => [e.id, e]));
  const rows = [];
  for (const ex of exMap.values()) {
    const series = exerciseSeries(ex.id, finished);
    if (!series.length) continue;
    const weighted = isWeightedSeries(series);
    const key = weighted ? 'e1rm' : 'maxReps';
    const best = bestPoint(series, key);
    const heaviest = weighted ? bestPoint(series, 'heaviest') : null;
    const ranged = series.filter((p) => start == null || p.ts >= start);
    rows.push({
      ex,
      lastDate: series[series.length - 1].date,
      sub: weighted
        ? `Bestwert ${formatNum(heaviest.m.heaviest)} kg × ${formatNum(heaviest.m.heaviestSet.reps)} · 1RM ≈ ${METRICS.e1rm.format(best.m.e1rm)}`
        : `Bestwert ${METRICS.maxReps.format(best.m.maxReps)} (Körpergewicht)`,
      trend: trend(ranged, key),
    });
  }
  rows.sort((a, b) => (a.lastDate < b.lastDate ? 1 : a.lastDate > b.lastDate ? -1 : a.ex.name.localeCompare(b.ex.name, 'de')));

  const content = h('div', { class: 'stack' },
    rangeFilter(() => refresh()),

    h('section', { class: 'card chart-card' },
      h('div', { class: 'chart-head' },
        h('h2', { class: 'chart-title', text: 'Einheiten pro Woche' }),
        h('p', { class: 'chart-sub', text: `${inRange.length} ${inRange.length === 1 ? 'Einheit' : 'Einheiten'} ${range.text} · Ø ${avg.toLocaleString('de-DE', { maximumFractionDigits: 1 })} pro Woche` }),
      ),
      h('div', { class: 'chart-box chart-box-bar' }, barCanvas),
      weekTable,
    ),

    h('h2', { class: 'section-title', text: 'Übungen' }),
    h('p', { class: 'muted small hint-line', text: `Bestwert = bester Satz insgesamt. Trend = Veränderung ${range.text} (1RM geschätzt bzw. meiste Wdh.).` }),
    h('div', { class: 'list' }, rows.map((r) => h('a', { class: 'list-item', href: `#/fortschritt/${r.ex.id}` },
      h('div', { class: 'list-item-main' },
        h('div', { class: 'list-item-title', text: r.ex.name }),
        h('div', { class: 'list-item-sub wrap', text: r.sub }),
      ),
      trendChip(r.trend),
      icon('chevron', 'chev'),
    ))),
  );

  let chart = null;
  return {
    title: 'Fortschritt',
    content,
    mounted: async () => {
      chart = await barChart(barCanvas, {
        labels: weeks.map((w) => weekLabel.format(w)),
        values,
        muted: [currentIdx],
        tooltipLines: (i) => ({
          title: `Woche ab ${formatDateShort(toISODate(weeks[i]))}${i === currentIdx ? ' (laufend)' : ''}`,
          label: `${values[i]} ${values[i] === 1 ? 'Einheit' : 'Einheiten'}`,
        }),
      });
      if (!barCanvas.isConnected) chart.destroy();
    },
    cleanup: () => chart?.destroy(),
  };
}
