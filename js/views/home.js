// Startseite: Vorlage antippen → Training startet sofort.
// Läuft bereits ein Training, geht es direkt dorthin (auch nach Neuladen / App-Neustart).

import { h, icon, emptyState, toast, guard, replaceRoute } from '../ui.js';
import { Exercises, Sessions } from '../db.js';
import { listTemplates, getActiveSession, startSession, plural } from '../model.js';
import { isFinished } from '../stats.js';
import { formatDateShort, todayISO, toISODate, addDays } from '../util.js';
import { newTemplateFlow } from './templates.js';
import { backupStatus, prepareBackup, shareBackup } from '../backup.js';
import { refresh } from '../router.js';

/** Hinweis, wenn das letzte Backup älter als 14 Tage ist. Tipp auf "Sichern" exportiert sofort. */
async function backupBanner() {
  const status = await backupStatus();
  if (!status.due) return null;
  const { file } = await prepareBackup(); // vorab, damit der Teilen-Dialog direkt nach dem Tipp öffnet
  const text = status.lastBackupAt
    ? `Dein letztes Backup ist ${status.days} Tage alt.`
    : 'Du hast noch kein Backup deiner Trainingsdaten.';
  return h('div', { class: 'banner', role: 'status' },
    icon('database'),
    h('span', { class: 'banner-text', text }),
    h('button', {
      type: 'button',
      class: 'btn banner-btn',
      onclick: guard(async () => {
        try {
          const result = await shareBackup(file);
          if (result === 'cancelled') return;
          toast(result === 'shared' ? 'Backup gesichert' : `Backup gespeichert: ${file.name}`);
          refresh();
        } catch (err) {
          toast(`Backup fehlgeschlagen: ${err.message}`, { duration: 6000 });
        }
      }),
    }, 'Sichern'),
  );
}

function lastUsedText(iso) {
  if (!iso) return null;
  if (iso === todayISO()) return 'zuletzt heute';
  if (iso === toISODate(addDays(new Date(), -1))) return 'zuletzt gestern';
  return `zuletzt ${formatDateShort(iso)}`;
}

const start = (templateId) => guard(async () => {
  try {
    await startSession(templateId);
    replaceRoute('#/training');
  } catch (err) {
    toast(err.message);
  }
});

function templateCard(tpl, exMap, lastDate) {
  const names = tpl.items.map((i) => exMap.get(i.exerciseId)?.name).filter(Boolean);
  const meta = [plural(tpl.items.length, 'Übung', 'Übungen'), lastUsedText(lastDate)].filter(Boolean).join(' · ');
  return h('button', { type: 'button', class: 'tpl-card', onclick: start(tpl.id) },
    h('div', { class: 'tpl-card-main' },
      h('div', { class: 'tpl-card-title', text: tpl.name }),
      h('div', { class: 'tpl-card-sub', text: names.length ? names.join(' · ') : 'Noch keine Übungen' }),
      h('div', { class: 'tpl-card-meta', text: meta }),
    ),
    h('span', { class: 'tpl-card-go', 'aria-hidden': 'true' }, icon('play')));
}

export async function render() {
  if (await getActiveSession()) {
    replaceRoute('#/training');
    return null;
  }

  const [templates, exercises, sessions] = await Promise.all([listTemplates(), Exercises.all(), Sessions.all()]);
  const exMap = new Map(exercises.map((e) => [e.id, e]));
  const lastByTemplate = new Map();
  for (const s of sessions) {
    if (!isFinished(s)) continue;
    if (!lastByTemplate.has(s.templateId) || lastByTemplate.get(s.templateId) < s.date) lastByTemplate.set(s.templateId, s.date);
  }

  if (!templates.length) {
    return {
      title: 'Training',
      content: emptyState({
        iconName: 'dumbbell',
        title: 'Noch keine Vorlagen',
        text: 'Lege eine Trainingsvorlage an, z. B. „Push“ oder „Oberkörper A“. Danach startest du hier dein Training mit einem Tipp.',
        action: h('button', { type: 'button', class: 'btn btn-primary', onclick: newTemplateFlow }, icon('plus'), h('span', { text: 'Vorlage anlegen' })),
      }),
    };
  }

  const content = h('div', {},
    await backupBanner(),
    h('h2', { class: 'section-title', text: 'Training starten' }),
    h('div', { class: 'tpl-grid' }, templates.map((t) => templateCard(t, exMap, lastByTemplate.get(t.id)))),
  );

  return { title: 'Training', content };
}
