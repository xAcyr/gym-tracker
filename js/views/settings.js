// Einstellungen: Datensicherung (Export/Import), Datenübersicht, Demo-Daten, Speicher, App-Info.

import { h, icon, confirmDialog, alertDialog, toast, guard } from '../ui.js';
import { Exercises, Templates, Sessions, Meta } from '../db.js';
import { demoStatus, loadDemo, removeDemo } from '../demo.js';
import {
  prepareBackup, canShareFile, shareBackup, downloadBackup, backupStatus,
  readBackupFile, importBackup, restore, requestPersistence, isStandalone,
} from '../backup.js';
import { plural } from '../model.js';
import { getServiceWorkerVersion, checkForUpdate } from '../pwa.js';
import { formatTimestamp } from '../util.js';
import { APP_VERSION, BACKUP_REMINDER_DAYS } from '../config.js';
import { refresh } from '../router.js';

function kv(label, value) {
  return h('div', { class: 'kv' }, h('span', { text: label }), h('span', { class: 'v', text: value }));
}

function formatBytes(bytes) {
  if (bytes == null) return '–';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toLocaleString('de-DE', { maximumFractionDigits: 0 })} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`;
}

async function storageInfo() {
  const info = { supported: !!navigator.storage?.persist, persisted: null, usage: null };
  try {
    if (navigator.storage?.persisted) info.persisted = await navigator.storage.persisted();
    if (navigator.storage?.estimate) info.usage = (await navigator.storage.estimate()).usage;
  } catch { /* nicht verfügbar */ }
  return info;
}

const countsText = (c) => `${plural(c.sessions, 'Einheit', 'Einheiten')}, ${plural(c.templates, 'Vorlage', 'Vorlagen')}, ${plural(c.exercises, 'Übung', 'Übungen')}`;

function relativeDays(days) {
  if (days <= 0) return 'heute';
  if (days === 1) return 'gestern';
  return `vor ${days} Tagen`;
}

// ---------- Datensicherung ----------

function backupSection(prepared, status) {
  const { file } = prepared;
  const canShare = canShareFile(file);

  const statusLine = status.lastBackupAt
    ? `Letztes Backup: ${formatTimestamp(status.lastBackupAt)} (${relativeDays(status.days)})`
    : 'Noch kein Backup erstellt';

  const afterExport = (result) => {
    if (result === 'cancelled') return;
    toast(result === 'shared' ? 'Backup gesichert' : `Backup gespeichert: ${file.name}`);
    refresh();
  };

  const share = guard(async () => {
    try {
      afterExport(await shareBackup(file));
    } catch (err) {
      toast(`Teilen fehlgeschlagen: ${err.message}`, { duration: 6000 });
    }
  });

  const download = guard(async () => afterExport(await downloadBackup(file)));

  const fileInput = h('input', {
    type: 'file',
    accept: '.json,application/json',
    class: 'hidden',
    'aria-hidden': 'true',
    tabindex: '-1',
  });

  fileInput.addEventListener('change', guard(async () => {
    const chosen = fileInput.files?.[0];
    fileInput.value = '';
    if (!chosen) return;

    let parsed;
    try {
      parsed = await readBackupFile(chosen);
    } catch (err) {
      await alertDialog({ title: 'Import nicht möglich', message: `${err.message}\n\nDeine Daten wurden nicht verändert.` });
      return;
    }

    const current = { exercises: await Exercises.count(), templates: await Templates.count(), sessions: await Sessions.count() };
    const ok = await confirmDialog({
      title: 'Backup importieren?',
      message: `Backup${parsed.exportedAt ? ` vom ${formatTimestamp(parsed.exportedAt)}` : ''}: ${countsText(parsed.counts)}.\n\n`
        + `Es ersetzt deine aktuellen Daten (${countsText(current)}) vollständig.`,
      confirmText: 'Importieren und ersetzen',
      danger: true,
    });
    if (!ok) return;

    try {
      const previous = await importBackup(parsed);
      toast('Backup importiert', {
        action: 'Rückgängig',
        duration: 10000,
        onAction: async () => {
          await restore(previous);
          toast('Import rückgängig gemacht');
          refresh();
        },
      });
    } catch (err) {
      toast(`Import fehlgeschlagen – deine Daten sind unverändert. (${err.message})`, { duration: 8000 });
    }
    refresh();
  }));

  return h('div', { class: 'card stack' },
    h('p', { class: `backup-status${status.due ? ' due' : ''}` },
      icon(status.due ? 'info' : 'check'),
      h('span', { text: statusLine })),
    h('p', { class: 'muted small', text: `Das Backup enthält alle Übungen, Vorlagen und Einheiten als JSON-Datei. Leg es außerhalb des Handys ab, z. B. in iCloud Drive oder Google Drive. Nach ${BACKUP_REMINDER_DAYS} Tagen ohne Backup erinnert dich die Startseite.` }),
    canShare && h('button', { type: 'button', class: 'btn btn-block btn-primary', onclick: share },
      icon('share'), h('span', { text: 'Backup teilen / sichern' })),
    h('button', { type: 'button', class: `btn btn-block${canShare ? '' : ' btn-primary'}`, onclick: download },
      icon('download'), h('span', { text: 'Als Datei herunterladen' })),
    h('button', { type: 'button', class: 'btn btn-block', onclick: () => fileInput.click() },
      icon('upload'), h('span', { text: 'Backup importieren …' })),
    fileInput,
  );
}

// ---------- Demo-Daten ----------

function demoSection(status) {
  if (!status.loaded) {
    return h('div', { class: 'card stack' },
      h('p', { class: 'muted small', text: '8 Wochen fiktives Training (Push, Pull, Beine, Oberkörper) zum Ausprobieren von Vorbelegung, Diagrammen und Backup. Deine eigenen Daten bleiben unverändert.' }),
      h('button', {
        type: 'button',
        class: 'btn btn-block',
        onclick: guard(async () => {
          const r = await loadDemo();
          toast(`Demo geladen: ${plural(r.sessions, 'Einheit', 'Einheiten')}, ${plural(r.templates, 'Vorlage', 'Vorlagen')}`);
          refresh();
        }),
      }, icon('download'), h('span', { text: 'Demo-Daten laden' })),
    );
  }

  return h('div', { class: 'card stack' },
    h('p', { class: 'small', text: `Demo aktiv: ${plural(status.sessions, 'Einheit', 'Einheiten')}, ${plural(status.templates, 'Vorlage', 'Vorlagen')}, ${plural(status.exercises, 'Übung', 'Übungen')}.` }),
    h('button', {
      type: 'button',
      class: 'btn btn-block btn-danger',
      onclick: guard(async () => {
        const ok = await confirmDialog({
          title: 'Demo-Daten löschen?',
          message: 'Alle Demo-Einheiten werden entfernt. Demo-Vorlagen und -Übungen, die du selbst schon für ein Training benutzt hast, bleiben erhalten. Deine eigenen Daten bleiben unverändert.',
          confirmText: 'Demo löschen',
          danger: true,
        });
        if (!ok) return;
        const r = await removeDemo();
        toast(r.kept
          ? `Demo gelöscht (${plural(r.kept, 'Eintrag', 'Einträge')} behalten, weil du sie benutzt)`
          : 'Demo-Daten gelöscht');
        refresh();
      }),
    }, icon('trash'), h('span', { text: 'Demo-Daten löschen' })),
  );
}

// ---------- Seite ----------

export async function render() {
  const [exCount, tplCount, sessCount, meta, storage, demo, status, prepared, swVersion] = await Promise.all([
    Exercises.count(), Templates.count(), Sessions.count(), Meta.get(), storageInfo(), demoStatus(), backupStatus(), prepareBackup(),
    getServiceWorkerVersion(),
  ]);

  let persistedText = 'nicht unterstützt';
  if (storage.persisted != null) persistedText = storage.persisted ? 'Ja' : 'Nein';

  const persistButton = storage.supported && storage.persisted === false && h('button', {
    type: 'button',
    class: 'btn btn-block',
    onclick: guard(async () => {
      const granted = await requestPersistence({ force: true });
      toast(granted
        ? 'Der Speicher ist jetzt dauerhaft.'
        : 'Der Browser hat abgelehnt. Als installierte App auf dem Homescreen klappt es meist automatisch.', { duration: 6000 });
      refresh();
    }),
  }, icon('database'), h('span', { text: 'Dauerhaften Speicher anfordern' }));

  const content = h('div', {},
    h('h2', { class: 'section-title', text: 'Datensicherung' }),
    backupSection(prepared, status),

    h('h2', { class: 'section-title', text: 'Daten' }),
    h('div', { class: 'list' },
      kv('Übungen', String(exCount)),
      kv('Vorlagen', String(tplCount)),
      kv('Einheiten', String(sessCount)),
      kv('Größe eines Backups', formatBytes(prepared.file.size)),
    ),

    h('h2', { class: 'section-title', text: 'Testdaten' }),
    demoSection(demo),

    h('h2', { class: 'section-title', text: 'Speicher' }),
    h('div', { class: 'list' },
      kv('Dauerhaft gespeichert', persistedText),
      kv('Belegt', formatBytes(storage.usage)),
    ),
    persistButton && h('div', { style: { marginTop: '10px' } }, persistButton),
    h('p', { class: 'muted small', style: { margin: '8px 4px 0' }, text: 'Alle Daten liegen nur auf diesem Gerät. Es gibt keinen Server und keine Cloud – ein Backup ist deine einzige Sicherung.' }),

    h('h2', { class: 'section-title', text: 'Über' }),
    h('div', { class: 'list' },
      kv('App-Version', APP_VERSION),
      kv('Offline verfügbar', swVersion ? `Ja (Version ${swVersion})` : 'Nein – erst nach dem nächsten Öffnen'),
      kv('Datenformat', `Version ${meta.dataVersion ?? '–'}`),
      kv('Als App installiert', isStandalone() ? 'Ja' : 'Nein'),
    ),
    'serviceWorker' in navigator && h('button', {
      type: 'button',
      class: 'btn btn-block',
      style: { marginTop: '10px' },
      onclick: guard(async () => {
        if (!navigator.onLine) {
          toast('Du bist offline – Updates gibt es erst wieder mit Internet.');
          return;
        }
        const found = await checkForUpdate({ force: true });
        toast(found ? 'Neue Version gefunden – tippe oben auf „Aktualisieren“.' : 'Du hast die neueste Version.');
      }),
    }, icon('download'), h('span', { text: 'Nach Updates suchen' })),
  );

  return { title: 'Einstellungen', content };
}
