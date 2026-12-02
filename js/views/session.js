// Trainings-Screen. Zwei Modi:
//   #/training      → laufende Einheit (mit "Training beenden")
//   #/verlauf/:id   → abgeschlossene Einheit nachträglich bearbeiten (Schritt 5)
// Jede Änderung wird sofort gespeichert.

import {
  h, icon, iconButton, emptyState, toast, guard, confirmDialog, choiceDialog, openSheet, replaceRoute,
} from '../ui.js';
import { Sessions, Exercises, Templates } from '../db.js';
import {
  getActiveSession, newEntry, exerciseListChanged, templateFromSession, finishSession, deleteSession, DEFAULT_SETS,
} from '../model.js';
import {
  lastPerformance, formatSets, isFinished, bestsBefore, prSetIndexes, sessionRecords,
} from '../stats.js';
import { parseNum, formatNum, formatDateLong, formatDateShort, formatDuration, todayISO } from '../util.js';
import { pickExercises } from '../sheets/picker.js';
import { openExerciseSheet } from '../sheets/exercise.js';
import { openSummarySheet, recordCard } from '../sheets/summary.js';
import { refresh } from '../router.js';

export async function render({ params: [id] }) {
  const isHistory = id != null;
  const session = isHistory ? await Sessions.get(id) : await getActiveSession();

  if (!session) {
    if (!isHistory) {
      replaceRoute('#/');
      return null;
    }
    return {
      title: 'Training',
      back: '#/verlauf',
      content: emptyState({ iconName: 'history', title: 'Einheit nicht gefunden', text: 'Sie wurde vermutlich gelöscht.' }),
    };
  }
  // Eine laufende Einheit wird immer im Trainings-Modus angezeigt.
  if (isHistory && !isFinished(session)) {
    replaceRoute('#/training');
    return null;
  }

  const [allSessions, exerciseList] = await Promise.all([Sessions.allSorted(), Exercises.all()]);
  const history = allSessions.filter((s) => s.id !== session.id);
  let exMap = new Map(exerciseList.map((e) => [e.id, e]));
  const reloadExercises = async () => { exMap = new Map((await Exercises.all()).map((e) => [e.id, e])); };
  const nameOf = (exerciseId) => exMap.get(exerciseId)?.name ?? 'Unbekannte Übung';

  // ---------- Speichern ----------
  let saveFailed = false;
  const save = () => Sessions.put(session).then(() => { saveFailed = false; }).catch((err) => {
    if (!saveFailed) toast(`Speichern fehlgeschlagen: ${err.message}`, { duration: 6000 });
    saveFailed = true;
  });

  // ---------- Bestwerte dieser Einheit (nur im Verlauf) ----------
  const recordBanner = isHistory ? h('div', { class: 'record-banner' }) : null;
  let bannerTimer = null;

  function renderRecordBanner() {
    if (!recordBanner) return;
    const records = sessionRecords(session, history);
    const n = records.length;
    recordBanner.replaceChildren(...(n
      ? [recordCard(records, nameOf, { title: `${n} ${n === 1 ? 'neuer Bestwert' : 'neue Bestwerte'} in dieser Einheit` })]
      : []));
    recordBanner.classList.toggle('hidden', n === 0);
  }

  // Beim Bearbeiten nachziehen (gebündelt, falls mehrere Karten gleichzeitig melden)
  function updateRecordBanner() {
    if (!recordBanner) return;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(renderRecordBanner, 60);
  }

  // ---------- Übungskarten ----------
  const cardsEl = h('div', { class: 'ex-cards' });
  const cardEls = new Map();
  const emptyHint = h('div', { class: 'card empty-inline' },
    h('p', { class: 'muted', text: 'Noch keine Übungen in diesem Training. Füge unten welche hinzu.' }));

  function renderCards() {
    cardEls.clear();
    cardsEl.replaceChildren(...session.exercises.map((entry) => {
      const el = exerciseCard(entry);
      cardEls.set(entry, el);
      return el;
    }));
    emptyHint.classList.toggle('hidden', session.exercises.length > 0);
    reorderBtn.disabled = session.exercises.length < 2;
  }

  function rerenderCard(entry) {
    const old = cardEls.get(entry);
    const el = exerciseCard(entry);
    cardEls.set(entry, el);
    if (old) old.replaceWith(el);
  }

  function exerciseCard(entry) {
    const ex = exMap.get(entry.exerciseId);
    const last = lastPerformance(entry.exerciseId, history, session);
    const prev = bestsBefore(entry.exerciseId, history, session);
    const progress = h('span', { class: 'ex-card-progress' });
    const prBadge = h('span', { class: 'pr-badge hidden', title: 'Neuer Bestwert' }, icon('star'), h('span', { text: 'Bestwert' }));
    const card = h('section', { class: 'ex-card' });
    let rows = [];

    // Fortschritt (2/3) und Bestwert-Markierung nach jeder Änderung aktualisieren
    const updateMarks = () => {
      const done = entry.sets.filter((s) => s.done).length;
      progress.textContent = `${done}/${entry.sets.length}`;
      card.classList.toggle('complete', entry.sets.length > 0 && done === entry.sets.length);
      const marks = prSetIndexes(entry.sets, prev);
      rows.forEach((row, i) => {
        row.classList.toggle('pr', marks.has(i));
        row.querySelector('.set-num').setAttribute('aria-label', `Satz ${i + 1}${marks.has(i) ? ' (neuer Bestwert)' : ''}: Optionen`);
      });
      prBadge.classList.toggle('hidden', marks.size === 0);
      updateRecordBanner();
    };
    rows = entry.sets.map((set, i) => setRow(entry, set, i, updateMarks));

    card.append(
      h('div', { class: 'ex-card-head' },
        h('button', { type: 'button', class: 'ex-card-title', onclick: openDetail(entry) }, nameOf(entry.exerciseId)),
        prBadge,
        progress,
        iconButton('more', `Optionen für ${nameOf(entry.exerciseId)}`, exerciseMenu(entry), 'muted-btn'),
      ),
      h('p', {
        class: 'ex-card-last',
        text: last ? `Letztes Mal · ${formatDateShort(last.session.date)}: ${formatSets(last.sets)}` : 'Erstes Mal – noch keine Werte',
      }),
      ex?.note && h('p', { class: 'ex-card-note' }, icon('note'), h('span', { text: ex.note })),
      entry.note && h('p', { class: 'ex-card-note today' }, icon('flag'), h('span', { text: `${isHistory ? 'Notiz' : 'Heute'}: ${entry.note}` })),
      entry.sets.length > 0 && h('div', { class: 'set-head', 'aria-hidden': 'true' },
        h('span', { text: 'Satz' }), h('span', { text: 'kg' }), h('span', { text: 'Wdh.' }), h('span')),
      h('div', { class: 'set-list' }, rows),
      h('div', { class: 'ex-card-foot' },
        h('button', { type: 'button', class: 'btn', disabled: entry.sets.length === 0, onclick: () => removeSet(entry, entry.sets.length - 1) },
          icon('minus'), h('span', { text: 'Satz' })),
        h('button', { type: 'button', class: 'btn', onclick: () => addSet(entry) },
          icon('plus'), h('span', { text: 'Satz' })),
      ),
    );
    updateMarks();
    return card;
  }

  function setRow(entry, set, index, onChange) {
    const row = h('div', { class: `set-row${set.done ? ' done' : ''}` });
    const check = h('button', {
      type: 'button',
      class: 'set-check',
      'aria-pressed': String(!!set.done),
      'aria-label': `Satz ${index + 1} abhaken`,
    }, icon('check'));

    check.addEventListener('click', () => {
      set.done = !set.done;
      row.classList.toggle('done', set.done);
      check.setAttribute('aria-pressed', String(set.done));
      if (set.done && navigator.userActivation?.isActive !== false) navigator.vibrate?.(12);
      onChange();
      save();
    });

    row.append(
      h('button', {
        type: 'button',
        class: 'set-num',
        text: String(index + 1),
        'aria-label': `Satz ${index + 1}: Optionen`,
        onclick: guard(async () => {
          const action = await choiceDialog({
            title: `${nameOf(entry.exerciseId)} – Satz ${index + 1}`,
            options: [{ label: 'Satz löschen', value: 'delete', icon: 'trash', danger: true }],
          });
          if (action === 'delete') removeSet(entry, index);
        }),
      }),
      numberInput(set, 'weight', `Satz ${index + 1}: Gewicht in kg (leer = Körpergewicht)`, onChange),
      numberInput(set, 'reps', `Satz ${index + 1}: Wiederholungen`, onChange),
      check,
    );
    return row;
  }

  function numberInput(set, field, label, onChange) {
    const input = h('input', {
      class: 'set-input',
      type: 'text',
      inputmode: 'decimal',
      enterkeyhint: 'next',
      autocomplete: 'off',
      autocorrect: 'off',
      spellcheck: 'false',
      'aria-label': label,
      placeholder: '–',
      value: formatNum(set[field]),
    });

    input.addEventListener('input', () => {
      const raw = input.value.trim();
      const n = parseNum(raw);
      const invalid = raw !== '' && n == null;
      input.classList.toggle('invalid', invalid);
      if (invalid) return;
      set[field] = n;
      save();
      onChange();
    });

    // Beim Antippen alles markieren: Tippen ersetzt den vorbelegten Wert.
    input.addEventListener('focus', () => setTimeout(() => input.setSelectionRange(0, input.value.length), 0));

    // Beim Verlassen sauber formatieren ("22.5" → "22,5"; Ungültiges → letzter gültiger Wert).
    input.addEventListener('blur', () => {
      input.classList.remove('invalid');
      input.value = formatNum(set[field]);
    });

    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const all = [...cardsEl.querySelectorAll('.set-input')];
      const next = all[all.indexOf(input) + 1];
      if (next) next.focus();
      else input.blur();
    });
    return input;
  }

  // ---------- Sätze ----------

  function addSet(entry) {
    const prev = entry.sets[entry.sets.length - 1];
    entry.sets.push({ weight: prev?.weight ?? null, reps: prev?.reps ?? null, done: false });
    save();
    rerenderCard(entry);
  }

  function removeSet(entry, index) {
    if (index < 0 || index >= entry.sets.length) return;
    const [removed] = entry.sets.splice(index, 1);
    save();
    rerenderCard(entry);
    toast(`Satz ${index + 1} gelöscht`, {
      action: 'Rückgängig',
      duration: 4000,
      onAction: () => {
        entry.sets.splice(Math.min(index, entry.sets.length), 0, removed);
        save();
        rerenderCard(entry);
      },
    });
  }

  // ---------- Übungen ----------

  const openDetail = (entry) => guard(async () => {
    await openExerciseSheet(entry.exerciseId, {
      entry,
      entryLabel: isHistory ? 'Notiz für dieses Training' : 'Notiz nur für heute',
      onEntryChange: save,
      currentSessionId: session.id,
    });
    await reloadExercises();
    renderCards();
  });

  const exerciseMenu = (entry) => guard(async () => {
    const action = await choiceDialog({
      title: nameOf(entry.exerciseId),
      options: [
        { label: 'Details & Notiz', value: 'detail', icon: 'note' },
        { label: 'Übung austauschen', value: 'swap', icon: 'swap' },
        { label: 'Übung entfernen', value: 'remove', icon: 'trash', danger: true },
      ],
    });
    if (action === 'detail') await openDetail(entry)();
    if (action === 'swap') await swapExercise(entry);
    if (action === 'remove') removeExercise(entry);
  });

  async function swapExercise(entry) {
    const newId = await pickExercises({
      title: `${nameOf(entry.exerciseId)} austauschen`,
      multi: false,
      exclude: session.exercises.map((e) => e.exerciseId),
      excludeLabel: 'schon im Training',
    });
    await reloadExercises();
    if (!newId) return;
    const replacement = newEntry(newId, history, entry.sets.length || DEFAULT_SETS, session);
    Object.assign(entry, replacement);
    save();
    renderCards();
  }

  function removeExercise(entry) {
    const index = session.exercises.indexOf(entry);
    if (index < 0) return;
    session.exercises.splice(index, 1);
    save();
    renderCards();
    toast(`„${nameOf(entry.exerciseId)}“ entfernt`, {
      action: 'Rückgängig',
      duration: 4000,
      onAction: () => {
        session.exercises.splice(Math.min(index, session.exercises.length), 0, entry);
        save();
        renderCards();
      },
    });
  }

  const addExercises = guard(async () => {
    const ids = await pickExercises({
      exclude: session.exercises.map((e) => e.exerciseId),
      excludeLabel: 'schon im Training',
    });
    await reloadExercises();
    if (!ids?.length) return;
    session.exercises.push(...ids.map((exId) => newEntry(exId, history, DEFAULT_SETS, session)));
    save();
    renderCards();
    cardEls.get(session.exercises[session.exercises.length - ids.length])?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  const reorder = guard(async () => {
    const order = [...session.exercises];
    let sortable = null;
    const result = await openSheet((close) => {
      const list = h('div', { class: 'reorder-list' },
        order.map((entry) => h('div', { class: 'ex-row compact' },
          h('span', { class: 'drag-handle', 'aria-hidden': 'true' }, icon('grip')),
          h('div', { class: 'ex-row-name', text: nameOf(entry.exerciseId) }),
          h('span', { class: 'ex-row-meta', text: `${entry.sets.filter((s) => s.done).length}/${entry.sets.length}` }),
        )));
      sortable = window.Sortable?.create(list, {
        animation: 160,
        forceFallback: true,
        fallbackTolerance: 4,
        delay: 180, // auf dem Handy kurz gedrückt halten – normales Wischen scrollt weiter
        delayOnTouchOnly: true,
        ghostClass: 'drag-ghost',
        chosenClass: 'drag-chosen',
        dragClass: 'drag-active',
        onEnd: (evt) => {
          if (evt.oldIndex === evt.newIndex) return;
          const [moved] = order.splice(evt.oldIndex, 1);
          order.splice(evt.newIndex, 0, moved);
        },
      });
      return [
        h('h2', { text: 'Reihenfolge ändern' }),
        h('p', { class: 'sheet-text', text: 'Übung gedrückt halten und an die neue Position ziehen.' }),
        list,
        h('div', { class: 'sheet-actions' },
          h('button', { type: 'button', class: 'btn btn-lg btn-block btn-primary', text: 'Fertig', onclick: () => close(order) }),
        ),
      ];
    });
    sortable?.destroy();
    if (!result) return;
    session.exercises = result;
    save();
    renderCards();
  });

  // ---------- Beenden / Verwerfen ----------

  const finish = guard(async () => {
    const doneCount = session.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);
    if (doneCount === 0) {
      const ok = await confirmDialog({
        title: 'Noch kein Satz abgehakt',
        message: 'Trotzdem beenden? Nicht abgehakte Sätze mit Werten werden gespeichert, leere verworfen. Ein versehentlich gestartetes Training löschst du über ⋯ oben rechts.',
        confirmText: 'Beenden',
        cancelText: 'Weiter trainieren',
      });
      if (!ok) return;
    }

    let updatedTemplate = null;
    const template = session.templateId ? await Templates.get(session.templateId) : null;
    if (template && exerciseListChanged(session)) {
      const answer = await confirmDialog({
        title: 'Änderungen in die Vorlage übernehmen?',
        message: `Du hast Übungen hinzugefügt, entfernt, getauscht oder umsortiert. Soll „${template.name}“ künftig so aussehen?`,
        confirmText: 'Ja',
        cancelText: 'Nein',
      });
      if (answer === null) return; // Dialog weggetippt → nicht beenden
      if (answer) updatedTemplate = templateFromSession(template, session);
    }

    await finishSession(session, updatedTemplate);
    // Zusammenfassung mit allen neuen Bestwerten. Die Einheit ist bereits gespeichert –
    // wird die App jetzt geschlossen, geht nichts verloren.
    await openSummarySheet({
      session,
      records: sessionRecords(session, history),
      nameOf,
      templateUpdated: !!updatedTemplate,
    });
    replaceRoute('#/');
  });

  const changeDate = async () => {
    const value = await openSheet((close) => {
      const input = h('input', { class: 'input', type: 'date', value: session.date, max: todayISO(), required: true, 'aria-label': 'Datum' });
      return h('form', { onsubmit: (e) => { e.preventDefault(); if (input.value) close(input.value); } },
        h('h2', { text: 'Datum ändern' }),
        input,
        h('div', { class: 'sheet-actions' },
          h('button', { type: 'submit', class: 'btn btn-lg btn-block btn-primary', text: 'Speichern' }),
          h('button', { type: 'button', class: 'btn btn-lg btn-block', text: 'Abbrechen', onclick: () => close(null) }),
        ));
    });
    if (!value || value === session.date) return;
    session.date = value;
    await save();
    toast(`Datum geändert auf ${formatDateLong(value)}`);
    refresh();
  };

  const menu = guard(async () => {
    const action = await choiceDialog({
      title: session.templateName || 'Training',
      options: [
        isHistory && { label: 'Datum ändern', value: 'date', icon: 'history' },
        { label: isHistory ? 'Einheit löschen' : 'Training verwerfen', value: 'delete', icon: 'trash', danger: true },
      ].filter(Boolean),
    });
    if (action === 'date') {
      await changeDate();
      return;
    }
    if (action !== 'delete') return;
    const ok = await confirmDialog({
      title: isHistory ? 'Einheit löschen?' : 'Training verwerfen?',
      message: isHistory
        ? 'Die Einheit wird endgültig aus deinem Protokoll gelöscht.'
        : 'Alle Eingaben dieses Trainings werden gelöscht. Deine Vorlage bleibt unverändert.',
      confirmText: isHistory ? 'Löschen' : 'Verwerfen',
      danger: true,
    });
    if (!ok) return;
    await deleteSession(session.id);
    toast(isHistory ? 'Einheit gelöscht' : 'Training verworfen');
    replaceRoute(isHistory ? '#/verlauf' : '#/');
  });

  // ---------- Aufbau ----------

  const metaLine = h('p', { class: 'session-meta' });
  const updateMeta = () => {
    const end = session.finishedAt ?? Date.now();
    metaLine.textContent = `${formatDateLong(session.date)} · ${formatDuration(end - session.startedAt)}`;
  };
  updateMeta();
  const timer = isHistory ? null : setInterval(updateMeta, 30000);

  const reorderBtn = h('button', { type: 'button', class: 'btn btn-block', onclick: reorder }, icon('reorder'), h('span', { text: 'Reihenfolge' }));

  const noteInput = h('textarea', {
    class: 'textarea',
    id: 'session-note',
    rows: '3',
    maxlength: '1000',
    placeholder: 'Wie lief es? Schlaf, Energie, Schmerzen …',
    value: session.note || '',
    oninput: () => { session.note = noteInput.value; save(); },
  });

  renderCards();
  renderRecordBanner();

  const content = h('div', { class: `session-view${isHistory ? '' : ' has-finish-bar'}` },
    metaLine,
    recordBanner,
    emptyHint,
    cardsEl,
    h('div', { class: 'session-actions' },
      h('button', { type: 'button', class: 'btn btn-block', onclick: addExercises }, icon('plus'), h('span', { text: 'Übung' })),
      reorderBtn,
    ),
    h('label', { class: 'section-title', for: 'session-note', text: 'Notiz zur Einheit' }),
    noteInput,
    !isHistory && h('div', { class: 'finish-bar' },
      h('button', { type: 'button', class: 'btn btn-lg btn-block btn-success', onclick: finish },
        icon('flag'), h('span', { text: 'Training beenden' })),
    ),
  );

  return {
    title: session.templateName || 'Training',
    back: isHistory ? '#/verlauf' : null,
    actions: [iconButton('more', 'Weitere Aktionen', menu)],
    content,
    cleanup: () => { clearInterval(timer); clearTimeout(bannerTimer); },
  };
}
