// Vorlagen-Editor: Übungen hinzufügen, entfernen, per Drag & Drop sortieren, Satzzahl einstellen.
// Jede Änderung wird sofort gespeichert.

import { h, icon, iconButton, emptyState, toast, setHeader, goBack, guard } from '../ui.js';
import { Templates, Exercises } from '../db.js';
import { saveTemplate, countSets, plural, DEFAULT_SETS, MAX_SETS } from '../model.js';
import { pickExercises } from '../sheets/picker.js';
import { openExerciseSheet } from '../sheets/exercise.js';
import { templateMenu } from './templates.js';

export async function render({ params: [id] }) {
  const tpl = await Templates.get(id);
  if (!tpl) {
    return {
      title: 'Vorlage',
      back: '#/vorlagen',
      content: emptyState({ iconName: 'templates', title: 'Vorlage nicht gefunden', text: 'Sie wurde vermutlich gelöscht.' }),
    };
  }

  let exMap = new Map((await Exercises.all()).map((e) => [e.id, e]));
  const reloadExercises = async () => { exMap = new Map((await Exercises.all()).map((e) => [e.id, e])); };
  const save = () => saveTemplate(tpl);

  const summary = h('p', { class: 'muted small summary-line' });
  const listEl = h('div', { class: 'reorder-list' });
  const emptyEl = h('div', { class: 'card empty-inline' },
    h('p', { class: 'muted', text: 'Noch keine Übungen. Füge welche aus deiner Bibliothek hinzu oder lege neue an.' }),
  );

  function updateSummary() {
    summary.textContent = tpl.items.length
      ? `${plural(tpl.items.length, 'Übung', 'Übungen')} · ${plural(countSets(tpl), 'Satz', 'Sätze')} · zum Sortieren links am Griff ziehen`
      : '';
    emptyEl.classList.toggle('hidden', tpl.items.length > 0);
  }

  function setsLabel(n) {
    return plural(n, 'Satz', 'Sätze');
  }

  function rowFor(item) {
    const ex = exMap.get(item.exerciseId);
    const value = h('span', { class: 'stepper-value', text: setsLabel(item.sets) });
    const minus = h('button', { type: 'button', 'aria-label': 'Einen Satz weniger', onclick: () => changeSets(-1) }, icon('minus'));
    const plus = h('button', { type: 'button', 'aria-label': 'Einen Satz mehr', onclick: () => changeSets(1) }, icon('plus'));

    function changeSets(delta) {
      item.sets = Math.min(MAX_SETS, Math.max(1, item.sets + delta));
      value.textContent = setsLabel(item.sets);
      minus.disabled = item.sets <= 1;
      plus.disabled = item.sets >= MAX_SETS;
      updateSummary();
      save();
    }
    minus.disabled = item.sets <= 1;
    plus.disabled = item.sets >= MAX_SETS;

    const row = h('div', { class: 'ex-row' },
      h('span', { class: 'drag-handle', 'aria-label': 'Ziehen zum Sortieren' }, icon('grip')),
      h('button', {
        type: 'button',
        class: 'ex-row-main',
        onclick: openDetail(item.exerciseId),
      },
      h('div', { class: 'ex-row-name', text: ex?.name ?? 'Unbekannte Übung' }),
      ex?.note && h('div', { class: 'ex-row-note', text: ex.note }),
      ),
      iconButton('close', `${ex?.name ?? 'Übung'} entfernen`, () => removeItem(item), 'muted-btn'),
      h('div', { class: 'ex-row-sets' }, h('div', { class: 'stepper' }, minus, value, plus)),
    );
    return row;
  }

  function renderList() {
    listEl.replaceChildren(...tpl.items.map(rowFor));
    updateSummary();
  }

  function removeItem(item) {
    const index = tpl.items.indexOf(item);
    if (index < 0) return;
    tpl.items.splice(index, 1);
    save();
    renderList();
    const name = exMap.get(item.exerciseId)?.name ?? 'Übung';
    toast(`„${name}“ entfernt`, {
      action: 'Rückgängig',
      duration: 4000,
      onAction: () => {
        tpl.items.splice(Math.min(index, tpl.items.length), 0, item);
        save();
        renderList();
      },
    });
  }

  const openDetail = (exerciseId) => guard(async () => {
    await openExerciseSheet(exerciseId);
    await reloadExercises();
    renderList();
  });

  const addExercises = guard(async () => {
    const ids = await pickExercises({ exclude: tpl.items.map((i) => i.exerciseId) });
    await reloadExercises();
    if (!ids?.length) return;
    tpl.items.push(...ids.map((exerciseId) => ({ exerciseId, sets: DEFAULT_SETS })));
    await save();
    renderList();
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
  });

  const sortable = window.Sortable?.create(listEl, {
    handle: '.drag-handle',
    draggable: '.ex-row',
    animation: 160,
    forceFallback: true, // gleiches Verhalten auf iOS und Android
    fallbackTolerance: 4,
    ghostClass: 'drag-ghost',
    chosenClass: 'drag-chosen',
    dragClass: 'drag-active',
    scroll: true,
    scrollSensitivity: 90,
    scrollSpeed: 14,
    onEnd: (evt) => {
      if (evt.oldIndex === evt.newIndex) return;
      const [moved] = tpl.items.splice(evt.oldIndex, 1);
      tpl.items.splice(evt.newIndex, 0, moved);
      save();
    },
  });

  renderList();

  const menuBtn = iconButton('more', 'Vorlage bearbeiten', guard(async () => {
    const result = await templateMenu(tpl);
    if (result === 'deleted') goBack('#/vorlagen');
    else if (result === 'renamed') setHeader({ title: tpl.name, back: '#/vorlagen', actions: [menuBtn] });
  }));

  const content = h('div', { class: 'stack' },
    summary,
    emptyEl,
    listEl,
    h('button', { type: 'button', class: 'btn btn-lg btn-block', onclick: addExercises },
      icon('plus'), h('span', { text: 'Übungen hinzufügen' })),
  );

  return {
    title: tpl.name,
    back: '#/vorlagen',
    actions: [menuBtn],
    content,
    cleanup: () => sortable?.destroy(),
  };
}
