// Diagramme mit Chart.js (lokal in lib/, wird erst bei Bedarf geladen).
// Gestaltung: eine Datenreihe in Akzentblau, 2-px-Linie, Punkte mit Ring in Flächenfarbe,
// Balken max. 24 px mit runder Oberkante, dezentes Raster, Fadenkreuz + Tooltip beim Antippen,
// direkte Beschriftung nur für Bestwert und letzten Wert.

import { loadScript } from './ui.js';

const C = {
  accent: '#4d8dff',
  accentMuted: 'rgba(77, 141, 255, 0.45)',
  wash: 'rgba(77, 141, 255, 0.10)',
  grid: '#2a2f38',
  text: '#9198a4',
  strong: '#eceef2',
  surface: '#171a20',
  tooltip: '#2c313b',
};

let ready = null;

export function ensureChart() {
  if (!ready) {
    ready = loadScript('lib/chart.umd.min.js').then(() => {
      const { Chart } = window;
      Chart.defaults.color = C.text;
      Chart.defaults.borderColor = C.grid;
      Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
      Chart.defaults.font.size = 12;
      Chart.defaults.animation.duration = 250;
      Chart.defaults.plugins.legend.display = false;
      Object.assign(Chart.defaults.plugins.tooltip, {
        backgroundColor: C.tooltip,
        titleColor: C.text,
        bodyColor: C.strong,
        titleFont: { weight: '500', size: 12 },
        bodyFont: { weight: '600', size: 15 },
        footerColor: C.text,
        footerFont: { weight: '400', size: 12 },
        padding: 10,
        cornerRadius: 8,
        displayColors: false,
        caretSize: 0,
      });
      return Chart;
    });
    ready.catch(() => { ready = null; });
  }
  return ready;
}

// Senkrechte Haarlinie am angetippten Zeitpunkt (hinter den Punkten).
const crosshair = {
  id: 'crosshair',
  beforeDatasetsDraw(chart) {
    const active = chart.tooltip?.getActiveElements?.() || [];
    if (!active.length) return;
    const { x } = active[0].element;
    const { top, bottom } = chart.chartArea;
    const { ctx } = chart;
    ctx.save();
    ctx.strokeStyle = 'rgba(236, 238, 242, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
    ctx.stroke();
    ctx.restore();
  },
};

// Direkte Beschriftung ausgewählter Punkte (options.plugins.pointLabels.labels = [{ index, text }]).
// Reihenfolge = Priorität. Würde ein Label ein bereits gezeichnetes überdecken, entfällt es
// (der Wert bleibt über Kacheln, Tooltip und Tabelle erreichbar) – Labels werden nie gestapelt.
const pointLabels = {
  id: 'pointLabels',
  afterDatasetsDraw(chart, _args, opts) {
    const labels = opts?.labels || [];
    if (!labels.length) return;
    const meta = chart.getDatasetMeta(0);
    const { ctx, chartArea } = chart;
    const height = 14;
    const drawn = [];
    ctx.save();
    ctx.font = `600 12px ${window.Chart.defaults.font.family}`;
    ctx.fillStyle = C.strong;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    for (const { index, text } of labels) {
      const el = meta.data[index];
      if (!el) continue;
      const w = ctx.measureText(text).width;
      const x = Math.min(Math.max(el.x, chartArea.left + w / 2 + 2), chartArea.right - w / 2 - 2);
      // Liegt ein direkter Nachbarpunkt höher, gehört der Platz darüber ihm → Label unter den Punkt.
      const neighbors = [meta.data[index - 1], meta.data[index + 1]].filter(Boolean);
      const crowdedAbove = neighbors.some((n) => Math.abs(n.x - el.x) < w + 8 && n.y < el.y);
      let y = crowdedAbove ? el.y + 24 : el.y - 10;
      if (y - height < chartArea.top) y = el.y + 24; // kein Platz oben → unter den Punkt
      if (y > chartArea.bottom) y = el.y - 10;
      const box = { l: x - w / 2 - 4, r: x + w / 2 + 4, t: y - height, b: y };
      if (drawn.some((d) => box.l < d.r && box.r > d.l && box.t < d.b && box.b > d.t)) continue;
      drawn.push(box);
      ctx.fillText(text, x, y);
    }
    ctx.restore();
  },
};

/**
 * Liniendiagramm über die Zeit.
 * points: [{ x: Zeitstempel, y: Wert }]
 * formatY(v), formatX(ts), tooltipLines(index) → { title, label, footer }
 * labels: [{ index, text }] für die direkte Beschriftung
 */
export async function lineChart(canvas, { points, formatY, formatX, tooltipLines, labels = [] }) {
  const Chart = await ensureChart();
  const xs = points.map((p) => p.x);
  const day = 86400000;
  // x-Achse genau über die Daten (plus etwas Rand, damit Randpunkte nicht abgeschnitten werden)
  const span = xs[xs.length - 1] - xs[0];
  const pad = Math.max(day, span * 0.03);
  const xMin = span ? xs[0] - pad : xs[0] - 3 * day;
  const xMax = span ? xs[xs.length - 1] + pad : xs[0] + 3 * day;

  return new Chart(canvas, {
    type: 'line',
    data: {
      datasets: [{
        data: points,
        borderColor: C.accent,
        borderWidth: 2,
        borderCapStyle: 'round',
        borderJoinStyle: 'round',
        backgroundColor: C.wash,
        fill: 'start',
        tension: 0.25,
        pointRadius: 4,
        pointHoverRadius: 6,
        pointBackgroundColor: C.accent,
        pointBorderColor: C.surface,
        pointBorderWidth: 2,
        pointHoverBorderWidth: 2,
        pointHitRadius: 16,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 6, right: 6 } },
      interaction: { mode: 'nearest', axis: 'x', intersect: false },
      scales: {
        x: {
          type: 'linear',
          min: xMin,
          max: xMax,
          grid: { display: false },
          border: { color: C.grid },
          ticks: { maxTicksLimit: 5, maxRotation: 0, autoSkipPadding: 12, callback: (v) => formatX(v) },
        },
        y: {
          grace: '15%',
          grid: { color: C.grid, drawTicks: false },
          border: { display: false },
          ticks: { maxTicksLimit: 5, padding: 8, callback: (v) => formatY(v) },
        },
      },
      plugins: {
        tooltip: {
          callbacks: {
            title: (items) => tooltipLines(items[0].dataIndex).title,
            label: (item) => tooltipLines(item.dataIndex).label,
            footer: (items) => tooltipLines(items[0].dataIndex).footer || '',
          },
        },
        pointLabels: { labels },
      },
    },
    plugins: [crosshair, pointLabels],
  });
}

/**
 * Säulendiagramm (z. B. Einheiten pro Woche).
 * labels: Achsenbeschriftung, values: Zahlen, muted: Indizes in gedämpfter Farbe (laufende Woche)
 * tooltipLines(index) → { title, label }
 */
export async function barChart(canvas, { labels, values, muted = [], tooltipLines }) {
  const Chart = await ensureChart();
  const mutedSet = new Set(muted);
  return new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        data: values,
        backgroundColor: values.map((_, i) => (mutedSet.has(i) ? C.accentMuted : C.accent)),
        hoverBackgroundColor: values.map((_, i) => (mutedSet.has(i) ? 'rgba(77, 141, 255, 0.6)' : '#6ea2ff')),
        borderRadius: 4,
        borderSkipped: 'start', // rund an der Oberkante, eckig an der Grundlinie
        maxBarThickness: 24,
        categoryPercentage: 0.85,
        barPercentage: 0.9,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 6 } },
      interaction: { mode: 'index', axis: 'x', intersect: false },
      scales: {
        x: {
          grid: { display: false },
          border: { color: C.grid },
          ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 10 },
        },
        y: {
          beginAtZero: true,
          grace: '10%',
          grid: { color: C.grid, drawTicks: false },
          border: { display: false },
          ticks: { precision: 0, stepSize: 1, maxTicksLimit: 6, padding: 8 },
        },
      },
      plugins: {
        tooltip: {
          callbacks: {
            title: (items) => tooltipLines(items[0].dataIndex).title,
            label: (item) => tooltipLines(item.dataIndex).label,
          },
        },
      },
    },
  });
}
