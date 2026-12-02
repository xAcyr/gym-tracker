// Übungs-Auswahl: Bibliothek durchsuchen, eine oder mehrere Übungen wählen, neue anlegen.
// Wird von Vorlagen-Editor und Training verwendet.

import { h, icon, iconButton, openSheet } from '../ui.js';
import { listExercises, createExercise, normalize, cleanName } from '../model.js';
import { byName } from '../util.js';

/**
 * multi = true  → liefert ein Array von Übungs-IDs (oder null)
 * multi = false → liefert eine einzelne ID (oder null)
 * exclude: IDs, die bereits enthalten sind (werden ausgegraut angezeigt)
 */
export async function pickExercises({ title = 'Übungen hinzufügen', multi = true, exclude = [], excludeLabel = 'bereits enthalten' } = {}) {
  let all = await listExercises();
  const excluded = new Set(exclude);

  return openSheet((close) => {
    const selected = [];

    const search = h('input', {
      class: 'input',
      type: 'search',
      placeholder: all.length ? 'Suchen oder neu anlegen' : 'Name der ersten Übung',
      autocomplete: 'off',
      autocapitalize: 'sentences',
      enterkeyhint: 'search',
      'aria-label': 'Übung suchen',
      autofocus: all.length === 0,
      'data-select': 'false',
    });

    const createBtn = h('button', { type: 'button', class: 'btn btn-block picker-create hidden' });
    const list = h('div', { class: 'list' });
    const confirmBtn = multi
      ? h('button', { type: 'button', class: 'btn btn-lg btn-block btn-primary', onclick: () => close(selected.length ? [...selected] : null) })
      : null;

    function updateConfirm() {
      if (!confirmBtn) return;
      confirmBtn.disabled = selected.length === 0;
      confirmBtn.textContent = selected.length > 1
        ? `${selected.length} Übungen hinzufügen`
        : selected.length === 1 ? '1 Übung hinzufügen' : 'Übungen auswählen';
    }

    function row(ex) {
      const isExcluded = excluded.has(ex.id);
      const isSelected = selected.includes(ex.id);
      return h('button', {
        type: 'button',
        class: `list-item picker-item${isSelected ? ' selected' : ''}`,
        disabled: isExcluded,
        'aria-pressed': multi ? String(isSelected) : null,
        onclick: () => choose(ex.id),
      },
      h('div', { class: 'list-item-main' },
        h('div', { class: 'list-item-title', text: ex.name }),
        (isExcluded || ex.note) && h('div', { class: 'list-item-sub', text: isExcluded ? excludeLabel : ex.note }),
      ),
      multi ? h('span', { class: 'check-circle' }, icon('check')) : icon('chevron', 'chev'));
    }

    function render() {
      const q = normalize(search.value);
      const items = all.filter((e) => !q || normalize(e.name).includes(q));
      const exact = q && all.some((e) => normalize(e.name) === q);

      createBtn.classList.toggle('hidden', !q || exact);
      createBtn.replaceChildren(icon('plus'), h('span', { text: `„${cleanName(search.value)}“ neu anlegen` }));

      list.replaceChildren(...items.map(row));
      list.classList.toggle('hidden', items.length === 0);
      emptyHint.classList.toggle('hidden', items.length > 0 || !!q);
    }

    function choose(id) {
      if (!multi) {
        close(id);
        return;
      }
      const i = selected.indexOf(id);
      if (i >= 0) selected.splice(i, 1);
      else selected.push(id);
      render();
      updateConfirm();
    }

    createBtn.addEventListener('click', async () => {
      const name = cleanName(search.value);
      if (!name) return;
      const { exercise, created } = await createExercise(name);
      if (created) all = [...all, exercise].sort(byName);
      if (!multi) {
        close(exercise.id);
        return;
      }
      if (!selected.includes(exercise.id) && !excluded.has(exercise.id)) selected.push(exercise.id);
      search.value = '';
      render();
      updateConfirm();
    });

    search.addEventListener('input', render);
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (!createBtn.classList.contains('hidden')) createBtn.click();
        else search.blur();
      }
    });

    const emptyHint = h('p', { class: 'muted small picker-empty', text: 'Deine Bibliothek ist noch leer. Tippe oben einen Namen ein, z. B. „Bankdrücken“.' });

    render();
    updateConfirm();

    return [
      h('div', { class: 'sheet-head' },
        h('div', { class: 'sheet-title-row' },
          h('h2', { text: title }),
          iconButton('close', 'Schließen', () => close(null)),
        ),
        h('div', { class: 'search-wrap' }, icon('search'), search),
        createBtn,
      ),
      h('div', { class: 'sheet-scroll' }, emptyHint, list),
      h('div', { class: 'sheet-foot' },
        confirmBtn,
        !multi && h('button', { type: 'button', class: 'btn btn-lg btn-block', text: 'Abbrechen', onclick: () => close(null) }),
      ),
    ];
  }, { className: 'sheet-tall' });
}
