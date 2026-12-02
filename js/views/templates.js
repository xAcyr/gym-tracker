// Vorlagen-Liste: anlegen, umbenennen, duplizieren, löschen. Umschalter zur Übungsbibliothek.

import { h, icon, iconButton, segmented, emptyState, promptDialog, confirmDialog, choiceDialog, toast, guard } from '../ui.js';
import { listTemplates, createTemplate, saveTemplate, duplicateTemplate, deleteTemplate, cleanName, countSets, plural } from '../model.js';
import { navigate, refresh } from '../router.js';

export function libraryTabs(active) {
  return segmented(
    [{ label: 'Vorlagen', value: '#/vorlagen' }, { label: 'Übungen', value: '#/uebungen' }],
    active,
    (hash) => navigate(hash, { replace: true }),
  );
}

export const newTemplateFlow = guard(async () => {
  const name = await promptDialog({ title: 'Neue Vorlage', placeholder: 'z. B. Push oder Oberkörper A', confirmText: 'Anlegen', maxLength: 60 });
  if (!name) return;
  const tpl = await createTemplate(name);
  navigate(`#/vorlagen/${tpl.id}`);
});

/**
 * Menü einer Vorlage (Umbenennen, Duplizieren, Löschen).
 * Liefert 'renamed' | 'duplicated' | 'deleted' | null.
 */
export async function templateMenu(tpl) {
  const action = await choiceDialog({
    title: tpl.name,
    options: [
      { label: 'Umbenennen', value: 'rename', icon: 'edit' },
      { label: 'Duplizieren', value: 'duplicate', icon: 'copy' },
      { label: 'Löschen', value: 'delete', icon: 'trash', danger: true },
    ],
  });

  if (action === 'rename') {
    const name = await promptDialog({ title: 'Vorlage umbenennen', value: tpl.name, maxLength: 60 });
    if (!name || cleanName(name) === tpl.name) return null;
    tpl.name = cleanName(name);
    await saveTemplate(tpl);
    return 'renamed';
  }

  if (action === 'duplicate') {
    const copy = await duplicateTemplate(tpl);
    toast(`„${copy.name}“ erstellt`, { action: 'Öffnen', onAction: () => navigate(`#/vorlagen/${copy.id}`) });
    return 'duplicated';
  }

  if (action === 'delete') {
    const ok = await confirmDialog({
      title: `„${tpl.name}“ löschen?`,
      message: 'Die Vorlage wird entfernt. Deine bisherigen Trainings und die Übungen in der Bibliothek bleiben erhalten.',
      confirmText: 'Löschen',
      danger: true,
    });
    if (!ok) return null;
    await deleteTemplate(tpl.id);
    toast(`„${tpl.name}“ gelöscht`);
    return 'deleted';
  }

  return null;
}

export async function render() {
  const templates = await listTemplates();

  const rows = templates.map((t) => h('div', { class: 'row-split' },
    h('a', { class: 'list-item', href: `#/vorlagen/${t.id}` },
      h('div', { class: 'list-item-main' },
        h('div', { class: 'list-item-title', text: t.name }),
        h('div', { class: 'list-item-sub', text: t.items.length ? `${plural(t.items.length, 'Übung', 'Übungen')} · ${plural(countSets(t), 'Satz', 'Sätze')}` : 'Noch keine Übungen' }),
      ),
    ),
    iconButton('more', `Aktionen für ${t.name}`, guard(async () => {
      if (await templateMenu(t)) refresh();
    })),
  ));

  const addBtn = h('button', { type: 'button', class: 'btn btn-lg btn-block btn-primary', onclick: newTemplateFlow },
    icon('plus'), h('span', { text: 'Neue Vorlage' }));

  const content = h('div', { class: 'stack' },
    libraryTabs('#/vorlagen'),
    templates.length
      ? h('div', { class: 'list' }, rows)
      : emptyState({ iconName: 'templates', title: 'Noch keine Vorlagen', text: 'Eine Vorlage ist dein Trainingsplan, z. B. „Push“ mit Bankdrücken, Schulterdrücken und Dips.' }),
    addBtn,
  );

  return { title: 'Vorlagen', content };
}
