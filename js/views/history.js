// Verlauf: alle abgeschlossenen Einheiten, neueste zuerst, nach Monaten gruppiert.
// Antippen öffnet die Einheit zum Ansehen und Bearbeiten (#/verlauf/:id).

import { h, icon, iconButton, emptyState, confirmDialog, choiceDialog, toast, guard } from '../ui.js';
import { Sessions } from '../db.js';
import { deleteSession, plural } from '../model.js';
import { isFinished, countDoneSets, sessionVolume, recordsBySession } from '../stats.js';
import { parseISODate, formatInt, formatDuration } from '../util.js';
import { navigate, refresh } from '../router.js';

const monthFmt = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' });
const weekdayFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });

function sessionRow(s, recordCount) {
  const date = parseISODate(s.date);
  const sets = countDoneSets(s);
  const volume = sessionVolume(s);
  const sub = [
    plural(s.exercises.length, 'Übung', 'Übungen'),
    plural(sets, 'Satz', 'Sätze'),
    volume > 0 && `${formatInt(volume)} kg`,
  ].filter(Boolean).join(' · ');

  const menu = guard(async () => {
    const action = await choiceDialog({
      title: `${s.templateName || 'Training'} · ${date.toLocaleDateString('de-DE')}`,
      options: [
        { label: 'Ansehen & bearbeiten', value: 'open', icon: 'edit' },
        { label: 'Einheit löschen', value: 'delete', icon: 'trash', danger: true },
      ],
    });
    if (action === 'open') navigate(`#/verlauf/${s.id}`);
    if (action !== 'delete') return;
    const ok = await confirmDialog({
      title: 'Einheit löschen?',
      message: `${s.templateName || 'Training'} vom ${date.toLocaleDateString('de-DE')} wird endgültig aus deinem Protokoll gelöscht.`,
      confirmText: 'Löschen',
      danger: true,
    });
    if (!ok) return;
    await deleteSession(s.id);
    toast('Einheit gelöscht');
    refresh();
  });

  return h('div', { class: 'row-split' },
    h('a', { class: 'list-item', href: `#/verlauf/${s.id}` },
      h('div', { class: 'date-badge', 'aria-hidden': 'true' },
        h('span', { class: 'date-badge-wd', text: weekdayFmt.format(date).replace('.', '') }),
        h('span', { class: 'date-badge-day', text: String(date.getDate()) }),
      ),
      h('div', { class: 'list-item-main' },
        h('div', { class: 'list-item-title', text: s.templateName || 'Training' }),
        h('div', { class: 'list-item-sub wrap', text: sub }),
        s.note && h('div', { class: 'list-item-note', text: s.note }),
      ),
      recordCount > 0 && h('span', {
        class: 'pr-count',
        title: `${recordCount} ${recordCount === 1 ? 'neuer Bestwert' : 'neue Bestwerte'}`,
        'aria-label': `${recordCount} ${recordCount === 1 ? 'neuer Bestwert' : 'neue Bestwerte'}`,
      }, icon('star'), h('span', { text: String(recordCount) })),
    ),
    iconButton('more', `Aktionen für ${s.templateName || 'Training'} am ${date.toLocaleDateString('de-DE')}`, menu),
  );
}

export async function render() {
  const all = await Sessions.allSorted();
  const active = all.find((s) => !isFinished(s));
  const finished = all.filter(isFinished).reverse();

  if (!finished.length && !active) {
    return {
      title: 'Verlauf',
      content: emptyState({ iconName: 'history', title: 'Noch keine Einheiten', text: 'Hier erscheinen deine abgeschlossenen Trainings. Zum Ausprobieren kannst du in den Einstellungen Demo-Daten laden.' }),
    };
  }

  const records = recordsBySession(all);
  const groups = new Map();
  for (const s of finished) {
    const key = s.date.slice(0, 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }

  const content = h('div', {},
    active && h('a', { class: 'banner banner-live', href: '#/training' },
      icon('play'),
      h('span', { class: 'banner-text', text: `Läuft gerade: ${active.templateName || 'Training'} · seit ${formatDuration(Date.now() - active.startedAt)}` }),
      icon('chevron'),
    ),
    [...groups.entries()].map(([key, list]) => [
      h('h2', { class: 'section-title', text: `${monthFmt.format(parseISODate(`${key}-01`))} · ${list.length}` }),
      h('div', { class: 'list' }, list.map((s) => sessionRow(s, records.get(s.id)?.length ?? 0))),
    ]),
  );

  return { title: 'Verlauf', content };
}
