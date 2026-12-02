// Einstiegspunkt: Datenbank öffnen, Daten migrieren, Navigation starten.

import { openDB } from './db.js';
import { migrateStored } from './migrate.js';
import { requestPersistence } from './backup.js';
import { registerServiceWorker } from './pwa.js';
import { h, icon } from './ui.js';
import { defineRoutes, startRouter } from './router.js';

import * as homeView from './views/home.js';
import * as sessionView from './views/session.js';
import * as historyView from './views/history.js';
import * as progressView from './views/progress.js';
import * as progressExerciseView from './views/progress-exercise.js';
import * as templatesView from './views/templates.js';
import * as templateEditView from './views/template-edit.js';
import * as exercisesView from './views/exercises.js';
import * as settingsView from './views/settings.js';

const TABS = [
  { id: 'training', label: 'Training', icon: 'dumbbell', href: '#/' },
  { id: 'verlauf', label: 'Verlauf', icon: 'history', href: '#/verlauf' },
  { id: 'fortschritt', label: 'Fortschritt', icon: 'chart', href: '#/fortschritt' },
  { id: 'vorlagen', label: 'Vorlagen', icon: 'templates', href: '#/vorlagen' },
  { id: 'einstellungen', label: 'Einstellungen', icon: 'settings', href: '#/einstellungen' },
];

const ROUTES = [
  { path: /^\/$/, view: homeView, tab: 'training' },
  { path: /^\/training$/, view: sessionView, tab: 'training' },
  { path: /^\/verlauf$/, view: historyView, tab: 'verlauf' },
  { path: /^\/verlauf\/([\w-]+)$/, view: sessionView, tab: 'verlauf' },
  { path: /^\/fortschritt$/, view: progressView, tab: 'fortschritt' },
  { path: /^\/fortschritt\/([\w-]+)$/, view: progressExerciseView, tab: 'fortschritt' },
  { path: /^\/vorlagen$/, view: templatesView, tab: 'vorlagen' },
  { path: /^\/vorlagen\/([\w-]+)$/, view: templateEditView, tab: 'vorlagen' },
  { path: /^\/uebungen$/, view: exercisesView, tab: 'vorlagen' },
  { path: /^\/einstellungen$/, view: settingsView, tab: 'einstellungen' },
];

function buildTabbar() {
  const nav = document.getElementById('tabbar');
  nav.replaceChildren(...TABS.map((t) =>
    h('a', { class: 'tab', href: t.href, dataset: { tab: t.id } }, icon(t.icon), h('span', { text: t.label })),
  ));
}

function setActiveTab(tabId) {
  for (const a of document.querySelectorAll('.tab')) {
    const active = a.dataset.tab === tabId;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

function showFatal(err) {
  console.error(err);
  document.getElementById('view').replaceChildren(
    h('div', { class: 'fatal' },
      h('strong', { text: 'Die App konnte nicht starten.' }),
      h('p', { class: 'small', style: { marginTop: '8px' }, text: String(err?.message || err) }),
      h('p', { class: 'small muted', style: { marginTop: '8px' }, text: 'Im privaten Modus mancher Browser ist kein dauerhafter Speicher verfügbar.' }),
    ),
  );
}

async function boot() {
  try {
    await openDB();
    await migrateStored();
  } catch (err) {
    showFatal(err);
    return;
  }
  // Beim ersten Start (und erstmals als installierte App) dauerhaften Speicher anfragen.
  requestPersistence().catch(() => {});
  buildTabbar();
  defineRoutes(ROUTES, { onChange: (route) => setActiveTab(route.tab) });
  startRouter();
  registerServiceWorker();
}

boot();
