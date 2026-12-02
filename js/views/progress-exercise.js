// Fortschritt einer Übung: Liniendiagramm über die Zeit.
// Kennzahl umschaltbar (schwerster Satz / 1RM geschätzt / Volumen; ohne Gewicht: Wiederholungen),
// Zeitraum 4 Wochen / 3 Monate / 1 Jahr / alles. Darunter Kennzahl-Kacheln und Tabellenansicht.

import { h, icon, emptyState, segmented, guard } from '../ui.js';
import { Sessions, Exercises } from '../db.js';
import {
  exerciseSeries, isWeightedSeries, bestPoint, trend, METRICS, WEIGHTED_METRICS, BODYWEIGHT_METRICS,
} from '../stats.js';
import { formatDateShort, formatDateLong } from '../util.js';
import { lineChart } from '../charts.js';
import { openExerciseSheet } from '../sheets/exercise.js';
import { refresh } from '../router.js';
import { getRange, rangeFilter, rangeStart, trendChip } from './progress.js';

const axisDate = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });
const yFmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const yFmtBig = new Intl.NumberFormat('de-DE', { notation: 'compact', maximumFractionDigits: 1 });

function getMetric(weighted) {
  const key = localStorage.getItem(weighted ? 'gym.metric.w' : 'gym.metric.bw');
  const allowed = weighted ? WEIGHTED_METRICS : BODYWEIGHT_METRICS;
  return allowed.includes(key) ? key : allowed[weighted ? 1 : 0]; // Standard: 1RM bzw. meiste Wdh.
}

function tile(label, value, sub) {
  return h('div', { class: 'stat-tile' },
    h('div', { class: 'stat-label', text: label }),
    h('div', { class: 'stat-value' }, value),
    sub && h('div', { class: 'stat-sub', text: sub }));
}

export async function render({ params: [exerciseId] }) {
  const [exercise, sessionsAsc] = await Promise.all([Exercises.get(exerciseId), Sessions.allSorted()]);
  if (!exercise) {
    return {
      title: 'Fortschritt',
      back: '#/fortschritt',
      content: emptyState({ iconName: 'chart', title: 'Übung nicht gefunden' }),
    };
  }

  const series = exerciseSeries(exerciseId, sessionsAsc);
  const weighted = isWeightedSeries(series);
  const metricKey = getMetric(weighted);
  const metric = METRICS[metricKey];
  const range = getRange();
  const start = rangeStart(range);
  const points = series.filter((p) => (start == null || p.ts >= start) && metric.value(p.m) != null);

  const openDetails = guard(async () => {
    await openExerciseSheet(exerciseId);
    refresh();
  });

  const filters = h('div', { class: 'stack' },
    segmented(
      (weighted ? WEIGHTED_METRICS : BODYWEIGHT_METRICS).map((k) => ({ label: METRICS[k].label, value: k })),
      metricKey,
      (k) => { localStorage.setItem(weighted ? 'gym.metric.w' : 'gym.metric.bw', k); refresh(); },
    ),
    rangeFilter(() => refresh()),
  );

  const detailsBtn = h('button', { type: 'button', class: 'btn btn-block', onclick: openDetails },
    icon('note'), h('span', { text: 'Alle Sätze & Notizen' }));

  if (!series.length) {
    return {
      title: exercise.name,
      back: '#/fortschritt',
      content: h('div', { class: 'stack' },
        emptyState({ iconName: 'chart', title: 'Noch keine Daten', text: 'Sobald du diese Übung in einem Training abhakst, erscheint hier der Verlauf.' }),
        detailsBtn),
    };
  }

  // ---------- Kacheln ----------
  const bestAll = bestPoint(series, metricKey);
  const last = [...series].reverse().find((p) => metric.value(p.m) != null);
  const t = trend(points, metricKey);
  const tiles = h('div', { class: 'stat-tiles' },
    tile('Bestwert', metric.format(metric.value(bestAll.m)), `${formatDateShort(bestAll.date)} · ${metric.detail(bestAll.m)}`),
    tile('Zuletzt', metric.format(metric.value(last.m)), `${formatDateShort(last.date)} · ${metric.detail(last.m)}`),
    tile('Trend', trendChip(t), t ? range.text : 'zu wenig Daten'),
  );

  // ---------- Diagramm ----------
  const canvas = h('canvas', { role: 'img', 'aria-label': `Liniendiagramm: ${metric.label} von ${exercise.name} ${range.text}` });
  const chartBody = points.length
    ? h('div', { class: 'chart-box chart-box-line' }, canvas)
    : h('p', { class: 'muted small chart-empty', text: `Keine Werte ${range.text}. Wähle einen längeren Zeitraum.` });

  const bestInRange = bestPoint(points, metricKey);
  const labels = [];
  if (points.length) {
    const lastIdx = points.length - 1;
    const bestIdx = points.indexOf(bestInRange);
    labels.push({ index: lastIdx, text: metric.format(metric.value(points[lastIdx].m)) });
    if (bestIdx !== lastIdx) labels.push({ index: bestIdx, text: metric.format(metric.value(bestInRange.m)) });
  }

  const table = points.length && h('details', { class: 'table-view' },
    h('summary', { text: 'Werte als Tabelle' }),
    h('table', {},
      h('thead', {}, h('tr', {}, h('th', { text: 'Datum' }), h('th', { text: metric.label }), h('th', { text: 'Details' }))),
      h('tbody', {}, [...points].reverse().map((p) => h('tr', {},
        h('td', { text: formatDateShort(p.date) }),
        h('td', { text: metric.format(metric.value(p.m)) + (p === bestAll ? ' ★' : '') }),
        h('td', { text: metric.detail(p.m) }),
      )))));

  const content = h('div', { class: 'stack' },
    filters,
    tiles,
    h('section', { class: 'card chart-card' },
      h('div', { class: 'chart-head' },
        h('h2', { class: 'chart-title', text: `${metric.label} (${metric.unit})` }),
        h('p', { class: 'chart-sub', text: `${points.length} ${points.length === 1 ? 'Training' : 'Trainings'} ${range.text}${weighted ? '' : ' · ohne Gewicht'}` }),
      ),
      chartBody,
      table,
    ),
    metricKey === 'e1rm' && h('p', { class: 'muted small hint-line', text: '1RM geschätzt nach Epley: Gewicht × (1 + Wdh. ÷ 30), jeweils bester Satz des Trainings.' }),
    detailsBtn,
  );

  let chart = null;
  return {
    title: exercise.name,
    back: '#/fortschritt',
    content,
    mounted: async () => {
      if (!points.length) return;
      const maxY = Math.max(...points.map((p) => metric.value(p.m)));
      chart = await lineChart(canvas, {
        points: points.map((p) => ({ x: p.ts, y: metric.value(p.m) })),
        formatX: (v) => axisDate.format(new Date(v)),
        formatY: (v) => (maxY >= 10000 ? yFmtBig.format(v) : yFmt.format(v)),
        tooltipLines: (i) => {
          const p = points[i];
          return {
            title: `${formatDateLong(p.date)} · ${p.session.templateName || 'Training'}`,
            label: metric.format(metric.value(p.m)),
            footer: metric.detail(p.m) + (p === bestAll ? ' · Bestwert' : ''),
          };
        },
        labels,
      });
      if (!canvas.isConnected) chart.destroy();
    },
    cleanup: () => chart?.destroy(),
  };
}
