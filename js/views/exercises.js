// Übungsbibliothek: alle Übungen, suchen, anlegen, antippen zum Bearbeiten.

import { h, icon, emptyState, promptDialog, toast, guard } from '../ui.js';
import { Templates } from '../db.js';
import { listExercises, createExercise, normalize, plural } from '../model.js';
import { openExerciseSheet } from '../sheets/exercise.js';
import { libraryTabs } from './templates.js';
import { refresh } from '../router.js';

export async function render() {
  const [exercises, templates] = await Promise.all([listExercises(), Templates.all()]);

  const templateCount = new Map();
  for (const t of templates) {
    for (const id of new Set(t.items.map((i) => i.exerciseId))) templateCount.set(id, (templateCount.get(id) || 0) + 1);
  }

  const rows = exercises.map((ex) => {
    const n = templateCount.get(ex.id) || 0;
    const sub = [ex.note, n ? `in ${plural(n, 'Vorlage', 'Vorlagen')}` : 'in keiner Vorlage'].filter(Boolean).join(' · ');
    return h('button', {
      type: 'button',
      class: 'list-item',
      dataset: { search: normalize(ex.name) },
      onclick: guard(async () => {
        await openExerciseSheet(ex.id, { allowDelete: true });
        refresh();
      }),
    },
    h('div', { class: 'list-item-main' },
      h('div', { class: 'list-item-title', text: ex.name }),
      h('div', { class: 'list-item-sub', text: sub }),
    ),
    icon('chevron', 'chev'));
  });

  const list = h('div', { class: 'list' }, rows);
  const noHits = h('p', { class: 'muted small hidden', style: { padding: '8px 4px' }, text: 'Keine Übung gefunden.' });

  const search = exercises.length > 6 && h('div', { class: 'search-wrap' },
    icon('search'),
    h('input', {
      class: 'input',
      type: 'search',
      placeholder: 'Übung suchen',
      autocomplete: 'off',
      'aria-label': 'Übung suchen',
      oninput: (e) => {
        const q = normalize(e.target.value);
        let visible = 0;
        for (const row of rows) {
          const show = !q || row.dataset.search.includes(q);
          row.classList.toggle('hidden', !show);
          if (show) visible += 1;
        }
        noHits.classList.toggle('hidden', visible > 0);
        list.classList.toggle('hidden', visible === 0);
      },
    }),
  );

  const addBtn = h('button', {
    type: 'button',
    class: 'btn btn-lg btn-block btn-primary',
    onclick: guard(async () => {
      const name = await promptDialog({ title: 'Neue Übung', placeholder: 'z. B. Bankdrücken', confirmText: 'Anlegen', maxLength: 80 });
      if (!name) return;
      const { exercise, created } = await createExercise(name);
      toast(created ? `„${exercise.name}“ angelegt` : `„${exercise.name}“ gibt es schon`);
      refresh();
    }),
  }, icon('plus'), h('span', { text: 'Neue Übung' }));

  const content = h('div', { class: 'stack' },
    libraryTabs('#/uebungen'),
    search,
    exercises.length
      ? list
      : emptyState({ iconName: 'dumbbell', title: 'Noch keine Übungen', text: 'Übungen legst du hier an oder direkt beim Bearbeiten einer Vorlage.' }),
    noHits,
    addBtn,
  );

  return { title: 'Übungen', content };
}
