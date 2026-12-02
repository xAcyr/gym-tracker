// Demo-Datensatz: 8 Wochen fiktives Training (Push / Pull / Beine + gelegentlich Oberkörper).
//
// - Alle Demo-Datensätze tragen `demo: true` und lassen sich so gezielt wieder entfernen.
// - Gibt es eine Übung mit gleichem Namen schon, wird sie wiederverwendet (keine Doppelten).
// - Die Werte sind reproduzierbar (fester Zufalls-Seed), die Daten liegen relativ zu heute.
// - Letzte Einheit ist GESTERN "Oberkörper" mit schwerem Bankdrücken (5 Wdh.). Startest du
//   danach "Push", muss Bankdrücken mit diesen Werten vorbelegt sein – nicht mit denen aus Push.

import { readAll, batch } from './db.js';
import { uid, toISODate, addDays } from './util.js';
import { findByName, normalize } from './model.js';

const DAYS = 56; // 8 Wochen

const EXERCISES = {
  bank: { name: 'Bankdrücken', note: 'Griff etwas breiter als schulterbreit' },
  schraeg: { name: 'Schrägbankdrücken Kurzhantel', note: 'Bank Stufe 3' },
  schulter: { name: 'Schulterdrücken Maschine', note: 'Sitz Stufe 4' },
  dips: { name: 'Dips', note: '' },
  seit: { name: 'Seitheben', note: '' },
  klimm: { name: 'Klimmzüge', note: 'Obergriff, volle Streckung' },
  rudern: { name: 'Langhantelrudern', note: '' },
  lat: { name: 'Latziehen', note: 'Knie-Polster Stufe 2' },
  face: { name: 'Face Pulls', note: 'Seil auf Augenhöhe' },
  curls: { name: 'Bizepscurls Kurzhantel', note: '' },
  squat: { name: 'Kniebeugen', note: '' },
  rdl: { name: 'Rumänisches Kreuzheben', note: '' },
  presse: { name: 'Beinpresse', note: 'Sitz Stufe 5, Füße mittig' },
  beuger: { name: 'Beinbeuger liegend', note: '' },
  waden: { name: 'Wadenheben stehend', note: '' },
};

// Progression über die 8 Wochen: Gewicht von → bis (in Schritten), Ziel-Wdh.
// bw = Körpergewicht (kein Gewicht, nur Wiederholungen).
const PLAN = {
  bank: { reps: 8, from: 60, to: 70, step: 2.5 },
  schraeg: { reps: 10, from: 20, to: 26, step: 2 },
  schulter: { reps: 10, from: 35, to: 42.5, step: 2.5 },
  dips: { bw: true, repsFrom: 8, repsTo: 12 },
  seit: { reps: 12, from: 8, to: 10, step: 1 },
  klimm: { bw: true, repsFrom: 5, repsTo: 9 },
  rudern: { reps: 8, from: 50, to: 60, step: 2.5 },
  lat: { reps: 10, from: 50, to: 57.5, step: 2.5 },
  face: { reps: 15, from: 15, to: 20, step: 2.5 },
  curls: { reps: 10, from: 12, to: 14, step: 1 },
  squat: { reps: 6, from: 70, to: 85, step: 2.5 },
  rdl: { reps: 8, from: 60, to: 75, step: 2.5 },
  presse: { reps: 12, from: 120, to: 150, step: 5 },
  beuger: { reps: 12, from: 35, to: 42.5, step: 2.5 },
  waden: { reps: 15, from: 60, to: 70, step: 5 },
};

const TEMPLATES = [
  { key: 'push', name: 'Push', items: [['bank', 3], ['schraeg', 3], ['schulter', 3], ['dips', 3], ['seit', 3]] },
  { key: 'pull', name: 'Pull', items: [['klimm', 3], ['rudern', 3], ['lat', 3], ['face', 3], ['curls', 3]] },
  { key: 'beine', name: 'Beine', items: [['squat', 4], ['rdl', 3], ['presse', 3], ['beuger', 3], ['waden', 3]] },
  {
    key: 'ok',
    name: 'Oberkörper',
    items: [['bank', 3], ['klimm', 3], ['schulter', 3], ['curls', 3]],
    // Schwerer Tag: Bankdrücken mit mehr Gewicht und weniger Wiederholungen
    overrides: { bank: { reps: 5, offset: 5 } },
  },
];

const SESSION_NOTES = [
  'Gut geschlafen, viel Energie',
  'Etwas müde nach der Arbeit',
  'Studio sehr voll, Reihenfolge angepasst',
  'Rechte Schulter leicht gezwickt',
  'Super Pump heute',
  'Nur 5 Stunden Schlaf',
];

const EXERCISE_NOTES = [
  'Langsam absenken (3 Sek.)',
  'Mit Gürtel',
  'Griff etwas enger probiert',
  'Letzter Satz mit Pause',
];

// Kleiner, reproduzierbarer Zufallsgenerator (mulberry32)
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSets(rand, plan, count, progress) {
  if (plan.bw) {
    const top = Math.max(1, Math.round(plan.repsFrom + (plan.repsTo - plan.repsFrom) * progress + (rand() - 0.5)));
    return Array.from({ length: count }, (_, i) => {
      let drop = 0;
      if (i === count - 1) drop = Math.round(rand() * 2);
      else if (i > 0 && rand() < 0.4) drop = 1;
      return { weight: null, reps: Math.max(1, top - drop), done: true };
    });
  }
  const raw = plan.from + (plan.to - plan.from) * progress + (plan.offset || 0);
  const weight = Math.round(Math.floor(raw / plan.step + 1e-9) * plan.step * 100) / 100;
  return Array.from({ length: count }, (_, i) => {
    let reps = plan.reps;
    if (i === count - 1) {
      const r = rand();
      if (r < 0.1) reps -= 2;
      else if (r < 0.4) reps -= 1;
    }
    return { weight, reps, done: true };
  });
}

/** Baut den Demo-Datensatz (ohne zu speichern). */
export function buildDemo({ exercises: existingExercises = [], templates: existingTemplates = [] } = {}, today = new Date()) {
  const rand = seeded(20261202);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const now = Date.now();
  const day0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const start = addDays(day0, -DAYS);

  // Übungen (vorhandene mit gleichem Namen wiederverwenden)
  const exIds = {};
  const exercises = [];
  for (const [key, def] of Object.entries(EXERCISES)) {
    const existing = findByName(existingExercises, def.name);
    if (existing) {
      exIds[key] = existing.id;
      continue;
    }
    const ex = { id: uid('ex_'), name: def.name, note: def.note, createdAt: now, demo: true };
    exIds[key] = ex.id;
    exercises.push(ex);
  }

  // Vorlagen (bei Namensgleichheit mit eigener Vorlage: "(Demo)" anhängen)
  const takenNames = new Set(existingTemplates.map((t) => normalize(t.name)));
  const tplByKey = {};
  const templates = TEMPLATES.map((def) => {
    const name = takenNames.has(normalize(def.name)) ? `${def.name} (Demo)` : def.name;
    const tpl = {
      id: uid('tp_'),
      name,
      items: def.items.map(([key, sets]) => ({ exerciseId: exIds[key], sets })),
      createdAt: now,
      updatedAt: now,
      demo: true,
    };
    tplByKey[def.key] = { tpl, def };
    return tpl;
  });

  // Trainingstage: Mo Push, Mi Pull, Fr Beine, in zwei Wochen zusätzlich Sa Oberkörper.
  // Woche 5 ist eine "Urlaubswoche" mit nur einer Einheit, ein paar Termine fallen zufällig aus.
  const schedule = [];
  for (let d = 0; d < DAYS - 1; d++) {
    const date = addDays(start, d);
    const week = Math.floor(d / 7);
    const weekday = date.getDay();
    let key = null;
    if (weekday === 1) key = 'push';
    else if (weekday === 3) key = 'pull';
    else if (weekday === 5) key = 'beine';
    else if (weekday === 6 && (week === 2 || week === 5)) key = 'ok';
    if (!key) continue;
    if (week === 4 && key !== 'push') continue;
    if (key !== 'ok' && rand() < 0.08) continue;
    schedule.push({ date, key });
  }
  schedule.push({ date: addDays(day0, -1), key: 'ok' }); // gestern

  const sessions = schedule.map(({ date, key }) => {
    const progress = (date - start) / (DAYS * 86400000);
    const { tpl, def } = tplByKey[key];
    const exOut = def.items.map(([exKey, count]) => ({
      exerciseId: exIds[exKey],
      note: rand() < 0.06 ? pick(EXERCISE_NOTES) : '',
      sets: makeSets(rand, { ...PLAN[exKey], ...(def.overrides?.[exKey] || {}) }, count, progress),
    }));
    const startedAt = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 17, 30).getTime() + Math.floor(rand() * 90) * 60000;
    return {
      id: uid('se_'),
      date: toISODate(date),
      templateId: tpl.id,
      templateName: tpl.name,
      note: rand() < 0.2 ? pick(SESSION_NOTES) : '',
      startedAt,
      finishedAt: startedAt + (50 + Math.floor(rand() * 30)) * 60000,
      startOrder: exOut.map((e) => e.exerciseId),
      exercises: exOut,
      demo: true,
    };
  });

  // Realistisch: einmal wurde der letzte Satz ausgelassen (Werte stehen da, aber nicht abgehakt).
  const skipped = sessions[Math.min(6, sessions.length - 2)];
  if (skipped) {
    const lastEx = skipped.exercises[skipped.exercises.length - 1];
    lastEx.sets[lastEx.sets.length - 1].done = false;
  }

  return { exercises, templates, sessions };
}

/** Wie viele Demo-Datensätze sind gespeichert? */
export async function demoStatus() {
  const data = await readAll();
  const count = (list) => list.filter((x) => x.demo).length;
  const status = { exercises: count(data.exercises), templates: count(data.templates), sessions: count(data.sessions) };
  status.loaded = status.exercises + status.templates + status.sessions > 0;
  return status;
}

/** Demo-Daten speichern (in einer Transaktion). */
export async function loadDemo() {
  const data = await readAll();
  const demo = buildDemo(data);
  await batch({ put: { exercises: demo.exercises, templates: demo.templates, sessions: demo.sessions } });
  return { exercises: demo.exercises.length, templates: demo.templates.length, sessions: demo.sessions.length };
}

/**
 * Demo-Daten entfernen. Eigene Daten bleiben unangetastet:
 * - Alle Demo-Einheiten werden gelöscht.
 * - Demo-Vorlagen, mit denen du selbst trainiert hast, bleiben (als normale Vorlagen).
 * - Demo-Übungen, die in eigenen Einheiten oder Vorlagen vorkommen, bleiben ebenfalls.
 */
export async function removeDemo() {
  const data = await readAll();
  const ownSessions = data.sessions.filter((s) => !s.demo);

  const usedTemplateIds = new Set(ownSessions.map((s) => s.templateId));
  const keptTemplates = data.templates.filter((t) => t.demo && usedTemplateIds.has(t.id));
  const deletedTemplates = data.templates.filter((t) => t.demo && !usedTemplateIds.has(t.id));
  const remainingTemplates = data.templates.filter((t) => !t.demo || usedTemplateIds.has(t.id));

  const usedExerciseIds = new Set([
    ...ownSessions.flatMap((s) => s.exercises.map((e) => e.exerciseId)),
    ...remainingTemplates.flatMap((t) => t.items.map((i) => i.exerciseId)),
  ]);
  const keptExercises = data.exercises.filter((e) => e.demo && usedExerciseIds.has(e.id));
  const deletedExercises = data.exercises.filter((e) => e.demo && !usedExerciseIds.has(e.id));
  const deletedSessions = data.sessions.filter((s) => s.demo);

  const unflag = ({ demo, ...rest }) => rest;
  await batch({
    put: { templates: keptTemplates.map(unflag), exercises: keptExercises.map(unflag) },
    del: {
      sessions: deletedSessions.map((s) => s.id),
      templates: deletedTemplates.map((t) => t.id),
      exercises: deletedExercises.map((e) => e.id),
    },
  });

  return {
    sessions: deletedSessions.length,
    templates: deletedTemplates.length,
    exercises: deletedExercises.length,
    kept: keptTemplates.length + keptExercises.length,
  };
}
