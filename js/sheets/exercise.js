// Übungs-Detail: Name ändern, dauerhafte Notiz, Notiz nur für heute (im Training),
// alle bisherigen Sätze und – nur in der Bibliothek – Löschen. Alles wird sofort gespeichert.

import { h, icon, iconButton, openSheet, confirmDialog, toast } from '../ui.js';
import { Exercises, Sessions } from '../db.js';
import { cleanName, findByName, exerciseUsage, deleteExercise, plural } from '../model.js';
import { isFinished, formatSet, recordsBySession, formatRecord } from '../stats.js';
import { formatDateLong } from '../util.js';

const HISTORY_PAGE = 15;

/**
 * Optionen:
 *   allowDelete      Löschen anbieten (nur in der Übungsbibliothek)
 *   entry            Übungs-Eintrag einer Einheit → Feld "Notiz nur für heute"
 *   entryLabel       Beschriftung dieses Feldes
 *   onEntryChange()  wird nach jeder Änderung der Tagesnotiz aufgerufen (speichert die Einheit)
 *   currentSessionId Einheit, aus der heraus geöffnet wurde (wird im Verlauf markiert)
 * Liefert beim Schließen 'deleted' oder die (ggf. geänderte) Übung.
 * Tippt man im Verlauf auf ein früheres Training, wird nach dem Schließen dorthin gewechselt.
 */
export async function openExerciseSheet(exerciseId, {
  allowDelete = false, entry = null, entryLabel = 'Notiz nur für heute', onEntryChange = null, currentSessionId = null,
} = {}) {
  const [exercise, all, usage, sessions] = await Promise.all([
    Exercises.get(exerciseId),
    Exercises.all(),
    exerciseUsage(exerciseId),
    Sessions.allSorted(),
  ]);
  if (!exercise) {
    toast('Übung nicht gefunden.');
    return null;
  }
  const current = { ...exercise };
  const past = sessions
    .filter((s) => isFinished(s) && s.exercises.some((e) => e.exerciseId === exerciseId))
    .reverse();
  // Rekord dieser Übung je Einheit (zum Zeitpunkt der Einheit)
  const allRecords = recordsBySession(sessions);
  const recordOf = (sessionId) => allRecords.get(sessionId)?.find((r) => r.exerciseId === exerciseId)?.record ?? null;
  const recordCount = past.filter((s) => recordOf(s.id)).length;

  const result = await openSheet((close) => {
    const title = h('h2', { text: current.name });
    const nameHint = h('p', { class: 'field-hint hidden' });

    const nameInput = h('input', {
      class: 'input',
      id: 'ex-name',
      value: current.name,
      maxlength: '80',
      autocomplete: 'off',
      autocapitalize: 'sentences',
      enterkeyhint: 'done',
      oninput: () => {
        const name = cleanName(nameInput.value);
        let problem = '';
        if (!name) problem = 'Der Name darf nicht leer sein.';
        else if (findByName(all, name, current.id)) problem = 'Diesen Namen gibt es schon.';
        nameHint.textContent = problem;
        nameHint.classList.toggle('hidden', !problem);
        if (problem) return;
        current.name = name;
        title.textContent = name;
        Exercises.put({ ...current });
      },
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); nameInput.blur(); } },
    });

    const noteInput = h('textarea', {
      class: 'textarea',
      id: 'ex-note',
      value: current.note || '',
      rows: '2',
      maxlength: '500',
      placeholder: 'z. B. Sitz Stufe 4, enger Griff',
      oninput: () => {
        current.note = noteInput.value.trim();
        Exercises.put({ ...current });
      },
    });

    const todayField = entry && h('div', { class: 'field' },
      h('label', { class: 'field-label', for: 'ex-today', text: entryLabel }),
      h('textarea', {
        class: 'textarea',
        id: 'ex-today',
        value: entry.note || '',
        rows: '2',
        maxlength: '300',
        placeholder: 'z. B. Schulter zwickt, Griff gewechselt',
        oninput: (e) => {
          entry.note = e.target.value.trim();
          onEntryChange?.();
        },
      }),
    );

    // ---------- Bisherige Sätze ----------
    const historyList = h('div', { class: 'hist-list' });
    let shown = 0;
    const moreBtn = h('button', { type: 'button', class: 'btn btn-block btn-ghost', onclick: () => showMore() });

    function historyItem(s) {
      const e = s.exercises.find((x) => x.exerciseId === exerciseId);
      const isCurrent = s.id === currentSessionId;
      const record = recordOf(s.id);
      const f = record && formatRecord(record);
      return h('button', {
        type: 'button',
        class: `hist-entry${isCurrent ? ' current' : ''}${record ? ' has-record' : ''}`,
        disabled: isCurrent,
        onclick: () => close({ navigate: `#/verlauf/${s.id}` }),
      },
      h('div', { class: 'hist-entry-head' },
        h('span', { class: 'hist-entry-date', text: formatDateLong(s.date) }),
        h('span', { class: 'hist-entry-tpl', text: isCurrent ? 'dieses Training' : (s.templateName || 'Training') }),
      ),
      h('div', { class: 'chips' }, e.sets.map((set, i) => {
        const isRecord = record?.indexes.has(i);
        return h('span', {
          class: `chip${set.done ? '' : ' undone'}${isRecord ? ' pr' : ''}`,
          title: isRecord ? 'Bestwert' : null,
        }, isRecord && '★ ', formatSet(set));
      })),
      f && h('p', { class: 'hist-entry-record' }, icon('star'), h('span', { text: `${f.title}: ${f.delta} · ${f.previous}` })),
      e.note && h('p', { class: 'hist-entry-note', text: e.note }));
    }

    function showMore() {
      const next = past.slice(shown, shown + HISTORY_PAGE);
      historyList.append(...next.map(historyItem));
      shown += next.length;
      moreBtn.textContent = `Ältere anzeigen (${past.length - shown})`;
      moreBtn.classList.toggle('hidden', shown >= past.length);
    }
    showMore();

    // ---------- Löschen ----------
    let deleteArea = null;
    if (allowDelete) {
      deleteArea = usage.sessionCount
        ? h('p', { class: 'muted small', style: { marginTop: '24px' }, text: 'Diese Übung steht in deinem Trainingsprotokoll und kann deshalb nicht gelöscht werden. Umbenennen geht jederzeit – die Historie bleibt erhalten.' })
        : h('button', {
          type: 'button',
          class: 'btn btn-block btn-danger',
          style: { marginTop: '24px' },
          onclick: async () => {
            const msg = usage.templates.length
              ? `Sie wird auch aus ${plural(usage.templates.length, 'Vorlage', 'Vorlagen')} entfernt.`
              : 'Das lässt sich nicht rückgängig machen.';
            const ok = await confirmDialog({ title: `„${current.name}“ löschen?`, message: msg, confirmText: 'Löschen', danger: true });
            if (!ok) return;
            await deleteExercise(current.id);
            toast(`„${current.name}“ gelöscht`);
            close('deleted');
          },
        }, icon('trash'), h('span', { text: 'Übung löschen' }));
    }

    const usageText = [
      usage.templates.length
        ? `In ${plural(usage.templates.length, 'Vorlage', 'Vorlagen')}: ${usage.templates.map((t) => t.name).join(', ')}`
        : 'In keiner Vorlage',
      usage.sessionCount ? plural(usage.sessionCount, 'Training', 'Trainings') : null,
    ].filter(Boolean).join(' · ');

    return [
      h('div', { class: 'sheet-head' },
        h('div', { class: 'sheet-title-row' }, title, iconButton('close', 'Schließen', () => close(null))),
        h('p', { class: 'muted small', text: usageText }),
      ),
      h('div', { class: 'sheet-scroll' },
        todayField,
        h('div', { class: 'field' },
          h('label', { class: 'field-label', for: 'ex-note', text: 'Dauerhafte Notiz' }),
          noteInput,
        ),
        h('div', { class: 'field' },
          h('label', { class: 'field-label', for: 'ex-name', text: 'Name' }),
          nameInput,
          nameHint,
        ),
        h('h3', {
          class: 'section-title',
          text: past.length
            ? `Bisherige Sätze · ${plural(past.length, 'Training', 'Trainings')}${recordCount ? ` · ★ ${recordCount}× Bestwert` : ''}`
            : 'Bisherige Sätze',
        }),
        past.length
          ? [historyList, moreBtn]
          : h('p', { class: 'muted small', text: 'Noch keine abgeschlossenen Trainings mit dieser Übung.' }),
        deleteArea,
      ),
    ];
  }, { className: 'sheet-tall' });

  if (result?.navigate) {
    location.hash = result.navigate;
    return { ...current };
  }
  return result === 'deleted' ? 'deleted' : { ...current };
}
