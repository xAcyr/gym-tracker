// Service Worker registrieren, auf Updates prüfen und "Neue Version verfügbar" anzeigen.

import { h, icon } from './ui.js';

const CHECK_INTERVAL = 30 * 60 * 1000; // beim Zurückkehren in die App höchstens alle 30 Min. prüfen

let registration = null;
let updateRequested = false;
let lastCheck = Date.now();

export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    registration = await navigator.serviceWorker.register('sw.js');
  } catch (err) {
    console.warn('Service Worker konnte nicht registriert werden:', err);
    return;
  }

  // Eine neue Version wartet schon (z. B. im Hintergrund geladen, App nie neu gestartet)?
  if (registration.waiting && navigator.serviceWorker.controller) showUpdateBar(registration.waiting);

  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      // "installed" + vorhandener Controller = Update (beim allerersten Besuch kein Hinweis)
      if (worker.state === 'installed' && navigator.serviceWorker.controller) showUpdateBar(worker);
    });
  });

  // Nur neu laden, wenn du selbst "Aktualisieren" getippt hast.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updateRequested) location.reload();
  });

  // Installierte Apps laufen oft tagelang weiter – beim Zurückkehren nach Updates schauen.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkForUpdate();
  });
}

/** Prüft auf eine neue Version. Liefert true, wenn eine gefunden wurde (Hinweis erscheint dann). */
export async function checkForUpdate({ force = false } = {}) {
  if (!registration) return false;
  if (!force && Date.now() - lastCheck < CHECK_INTERVAL) return false;
  lastCheck = Date.now();
  try {
    await registration.update();
  } catch {
    return false; // offline o. ä.
  }
  return !!(registration.installing || registration.waiting);
}

function showUpdateBar(worker) {
  if (document.querySelector('.update-bar')) return;
  const button = h('button', {
    type: 'button',
    class: 'btn update-btn',
    onclick: () => {
      updateRequested = true;
      button.disabled = true;
      button.textContent = 'Lädt …';
      worker.postMessage({ type: 'SKIP_WAITING' });
    },
  }, 'Aktualisieren');
  document.body.append(h('div', { class: 'update-bar', role: 'status' },
    icon('download'),
    h('span', { class: 'update-text', text: 'Neue Version verfügbar' }),
    button));
}

/** Version des aktiven Service Workers (= was offline verfügbar ist), oder null. */
export function getServiceWorkerVersion() {
  const controller = navigator.serviceWorker?.controller;
  if (!controller) return Promise.resolve(null);
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), 1500);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve(event.data?.version ?? null);
    };
    controller.postMessage({ type: 'GET_VERSION' }, [channel.port2]);
  });
}
