// Abschluss-Fenster nach "Training beenden": Eckdaten der Einheit und – hervorgehoben –
// alle neuen Bestwerte mit Verbesserung gegenüber vorher.

import { h, icon, openSheet } from '../ui.js';
import { countDoneSets, sessionVolume, formatRecord } from '../stats.js';
import { formatDuration, formatInt } from '../util.js';
import { plural } from '../model.js';

/** Liste der Rekorde als goldene Karte (wird auch im Verlauf benutzt). */
export function recordCard(records, nameOf, { title } = {}) {
  return h('section', { class: 'record-card' },
    h('div', { class: 'record-card-head' },
      icon('star'),
      h('span', { text: title ?? `${records.length} ${records.length === 1 ? 'neuer Bestwert' : 'neue Bestwerte'}` }),
    ),
    h('ul', { class: 'record-list' }, records.map(({ exerciseId, record }) => {
      const f = formatRecord(record);
      return h('li', { class: 'record-item' },
        h('div', { class: 'record-name', text: nameOf(exerciseId) }),
        h('div', { class: 'record-line' },
          h('span', { class: 'record-value', text: f.value }),
          h('span', { class: 'record-delta', text: f.delta }),
        ),
        h('div', { class: 'record-prev', text: `${f.title} · ${f.previous}` }),
      );
    })),
  );
}

/**
 * session: die gerade beendete Einheit, records: [{ exerciseId, record }],
 * nameOf(exerciseId) → Name, templateUpdated: Vorlage wurde angepasst.
 */
export function openSummarySheet({ session, records, nameOf, templateUpdated = false }) {
  const sets = countDoneSets(session);
  const volume = sessionVolume(session);
  const meta = [
    session.templateName || 'Training',
    formatDuration((session.finishedAt ?? Date.now()) - session.startedAt),
    plural(sets, 'Satz', 'Sätze'),
    volume > 0 && `${formatInt(volume)} kg`,
  ].filter(Boolean).join(' · ');

  // kurzes Doppel-Vibrieren bei neuen Bestwerten (nur Android, nur nach echtem Tipp)
  if (records.length && navigator.userActivation?.hasBeenActive) navigator.vibrate?.([30, 60, 30]);

  return openSheet((close) => [
    h('div', { class: 'summary-head' },
      h('span', { class: 'summary-check', 'aria-hidden': 'true' }, icon('check')),
      h('div', {},
        h('h2', { text: 'Training gespeichert' }),
        h('p', { class: 'summary-meta', text: meta }),
      ),
    ),
    records.length
      ? recordCard(records, nameOf)
      : h('p', { class: 'summary-none', text: 'Diesmal kein neuer Bestwert.' }),
    templateUpdated && h('p', { class: 'muted small', style: { marginTop: '12px' }, text: `Die Vorlage „${session.templateName}“ wurde aktualisiert.` }),
    h('div', { class: 'sheet-actions' },
      h('button', { type: 'button', class: 'btn btn-lg btn-block btn-primary', text: 'Fertig', onclick: () => close(true) }),
    ),
  ]);
}
