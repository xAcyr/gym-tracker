// Hash-Router (#/pfad). Braucht keine Server-Konfiguration – passt zu GitHub Pages.
//
// Eine View ist ein Modul mit `render({ params, path })`, das liefert:
//   { title, back?, actions?, content: Element, cleanup?(), mounted?() }
// oder null, wenn die View selbst umgeleitet hat.

import { h, setHeader, closeAllSheets, replaceRoute } from './ui.js';

const routes = [];
let current = null;
let renderToken = 0;
let lastIdx = 0;
let onRouted = () => {};

/** routes: [{ path: RegExp, view: Modul, tab: 'training' | … }] */
export function defineRoutes(list, { onChange } = {}) {
  routes.push(...list);
  if (onChange) onRouted = onChange;
}

export function startRouter() {
  window.addEventListener('hashchange', () => render());
  // Nach einem Neuladen kann oben ein Verlaufseintrag eines (nicht mehr offenen) Sheets liegen.
  if (history.state?.sheet) history.replaceState({ idx: history.state.idx }, '');
  render();
}

export function currentPath() {
  return (location.hash.slice(1) || '/').split('?')[0];
}

/** Zu einer Seite wechseln. Ist es die aktuelle, wird sie neu aufgebaut. */
export function navigate(hash, { replace = false } = {}) {
  if (location.hash === hash || (hash === '#/' && !location.hash)) refresh();
  else if (replace) replaceRoute(hash);
  else location.hash = hash;
}

/** Aktuelle Seite neu aufbauen, Scrollposition bleibt. */
export function refresh() {
  return render({ keepScroll: true });
}

// Nummeriert Verlaufseinträge, damit "Zurück" weiß, ob es eine vorherige App-Seite gibt.
function tagHistory() {
  let idx = history.state?.idx;
  if (idx == null) {
    idx = lastIdx + 1;
    history.replaceState({ ...(history.state || {}), idx }, '');
  }
  lastIdx = idx;
}

async function render({ keepScroll = false } = {}) {
  tagHistory();
  closeAllSheets();

  const path = currentPath();
  let match = null;
  for (const route of routes) {
    const m = route.path.exec(path);
    if (m) {
      match = { route, params: m.slice(1).map(decodeURIComponent) };
      break;
    }
  }
  if (!match) {
    replaceRoute('#/');
    return;
  }

  const token = ++renderToken;
  const scrollY = keepScroll ? window.scrollY : 0;
  let result;
  try {
    result = await match.route.view.render({ params: match.params, path });
  } catch (err) {
    console.error(err);
    result = {
      title: 'Fehler',
      back: '#/',
      content: h('div', { class: 'fatal' },
        h('strong', { text: 'Etwas ist schiefgelaufen.' }),
        h('p', { class: 'small muted', style: { marginTop: '8px' }, text: String(err?.message || err) }),
      ),
    };
  }

  // Inzwischen wurde schon woanders hin navigiert → dieses Ergebnis verwerfen.
  if (token !== renderToken) {
    result?.cleanup?.();
    return;
  }
  if (!result) return;

  current?.cleanup?.();
  current = result;
  setHeader(result);
  document.getElementById('view').replaceChildren(result.content);
  onRouted(match.route);
  window.scrollTo(0, scrollY);
  result.mounted?.();
}
