// Fachlogik für Übungen und Vorlagen (anlegen, kopieren, löschen, Namensprüfung).
// Speichert ausschließlich über die Speicherschicht db.js.

import { uid, byName, todayISO } from './util.js';
import { Exercises, Templates, Sessions, batch } from './db.js';
import { prefillSets, hasValue } from './stats.js';

export const DEFAULT_SETS = 3;
export const MAX_SETS = 20;

/** Leerzeichen bereinigen: "  Bank   drücken " → "Bank drücken" */
export function cleanName(s) {
  return String(s ?? '').trim().replace(/\s+/g, ' ');
}

/** Für Vergleiche und Suche: Groß/Klein und Akzente egal ("Übung" ≈ "ubung"). */
export function normalize(s) {
  return cleanName(s).toLocaleLowerCase('de-DE').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

// ---------- Übungen ----------

export async function listExercises() {
  return (await Exercises.all()).sort(byName);
}

export function findByName(list, name, exceptId = null) {
  const n = normalize(name);
  return list.find((e) => e.id !== exceptId && normalize(e.name) === n) || null;
}

/** Legt eine Übung an – oder liefert die vorhandene mit gleichem Namen. */
export async function createExercise(name, note = '') {
  const clean = cleanName(name);
  if (!clean) throw new Error('Name fehlt.');
  const existing = findByName(await Exercises.all(), clean);
  if (existing) return { exercise: existing, created: false };
  const exercise = { id: uid('ex_'), name: clean, note: note.trim(), createdAt: Date.now() };
  await Exercises.put(exercise);
  return { exercise, created: true };
}

/** Wo wird die Übung verwendet? */
export async function exerciseUsage(id) {
  const [templates, sessions] = await Promise.all([Templates.all(), Sessions.all()]);
  return {
    templates: templates.filter((t) => t.items.some((i) => i.exerciseId === id)).sort(byName),
    sessionCount: sessions.filter((s) => s.exercises.some((e) => e.exerciseId === id)).length,
  };
}

/** Löscht eine Übung samt Einträgen in Vorlagen. Nicht erlaubt, wenn sie im Protokoll vorkommt. */
export async function deleteExercise(id) {
  const usage = await exerciseUsage(id);
  if (usage.sessionCount > 0) {
    throw new Error('Die Übung kommt in Trainings vor und kann nicht gelöscht werden.');
  }
  const now = Date.now();
  const changed = usage.templates.map((t) => ({ ...t, items: t.items.filter((i) => i.exerciseId !== id), updatedAt: now }));
  await batch({ put: { templates: changed }, del: { exercises: [id] } });
}

// ---------- Vorlagen ----------

export async function listTemplates() {
  return (await Templates.all()).sort(byName);
}

export async function createTemplate(name, items = []) {
  const now = Date.now();
  const template = { id: uid('tp_'), name: cleanName(name), items, createdAt: now, updatedAt: now };
  await Templates.put(template);
  return template;
}

export function saveTemplate(template) {
  template.updatedAt = Date.now();
  return Templates.put(template);
}

export async function duplicateTemplate(template) {
  return createTemplate(`${template.name} (Kopie)`, template.items.map((i) => ({ ...i })));
}

export function deleteTemplate(id) {
  return Templates.delete(id);
}

// ---------- Trainingseinheiten ----------
// Eine Einheit läuft, solange finishedAt === null. Das ist die einzige Quelle für "läuft gerade".

export async function getActiveSession() {
  const running = (await Sessions.all()).filter((s) => s.finishedAt == null);
  running.sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
  return running[0] || null;
}

/** Startet eine Einheit aus einer Vorlage, mit Vorbelegung aus der jeweils letzten Leistung. */
export async function startSession(templateId) {
  const active = await getActiveSession();
  if (active) return active;
  const [template, sessions] = await Promise.all([Templates.get(templateId), Sessions.allSorted()]);
  if (!template) throw new Error('Vorlage nicht gefunden.');

  const session = {
    id: uid('se_'),
    date: todayISO(),
    templateId: template.id,
    templateName: template.name,
    note: '',
    startedAt: Date.now(),
    finishedAt: null,
    startOrder: template.items.map((i) => i.exerciseId),
    exercises: [],
  };
  session.exercises = template.items.map((i) => newEntry(i.exerciseId, sessions, i.sets, session));
  await Sessions.put(session);
  return session;
}

/** Neuer Übungs-Eintrag in einer Einheit, vorbelegt mit der letzten Leistung. */
export function newEntry(exerciseId, sessionsAsc, defaultSets, current) {
  return { exerciseId, note: '', sets: prefillSets(exerciseId, sessionsAsc, defaultSets, current) };
}

export function sameOrder(a, b) {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/** Wurden Übungen hinzugefügt, entfernt, getauscht oder umsortiert? */
export function exerciseListChanged(session) {
  return !sameOrder(session.exercises.map((e) => e.exerciseId), session.startOrder || []);
}

/** Vorlage an die Übungsliste der Einheit anpassen (bestehende Satzzahlen bleiben). */
export function templateFromSession(template, session) {
  return {
    ...template,
    items: session.exercises.map((e) => ({
      exerciseId: e.exerciseId,
      sets: template.items.find((i) => i.exerciseId === e.exerciseId)?.sets ?? Math.max(1, e.sets.length),
    })),
    updatedAt: Date.now(),
  };
}

/**
 * Einheit abschließen. Leere, nicht abgehakte Sätze und Übungen ohne Sätze werden entfernt.
 * updatedTemplate (optional) wird in derselben Transaktion gespeichert.
 */
export async function finishSession(session, updatedTemplate = null) {
  for (const e of session.exercises) e.sets = e.sets.filter((s) => s.done || hasValue(s));
  session.exercises = session.exercises.filter((e) => e.sets.length > 0);
  session.finishedAt = Date.now();
  await batch({ put: { sessions: [session], ...(updatedTemplate ? { templates: [updatedTemplate] } : {}) } });
  return session;
}

export function deleteSession(id) {
  return Sessions.delete(id);
}

export function countSets(template) {
  return template.items.reduce((sum, i) => sum + (i.sets || 0), 0);
}

export function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}
