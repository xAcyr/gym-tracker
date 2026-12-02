// DOM-Helfer: Elemente bauen, Icons, Kopfzeile, Bottom-Sheets (Dialoge), Toasts.

// ---------- Elemente ----------

/**
 * h('button', { class: 'btn', onclick: fn }, 'Text', kindElement)
 * Texte werden immer als Text eingefügt (kein innerHTML) – Namen aus Eingaben sind damit sicher.
 */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value == null || value === false) continue;
      if (key === 'class') el.className = value;
      else if (key === 'text') el.textContent = value;
      else if (key === 'value') el.value = value;
      else if (key === 'checked') el.checked = !!value;
      else if (key === 'style' && typeof value === 'object') Object.assign(el.style, value);
      else if (key === 'dataset') Object.assign(el.dataset, value);
      else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
      else if (value === true) el.setAttribute(key, '');
      else el.setAttribute(key, value);
    }
  }
  appendChildren(el, children);
  return el;
}

function appendChildren(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false || child === true) continue;
    el.append(child instanceof Node ? child : String(child));
  }
}

// ---------- Icons (eigene, schlichte Linien-Icons) ----------

const ICONS = {
  dumbbell: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>',
  history: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chart: '<path d="M4 20h16M7 16v-5M12 16V6M17 16V9"/>',
  templates: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9zM9 11h6M9 15h4"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  more: '<circle cx="5" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
  grip: '<circle cx="9" cy="6" r="1.5" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.5" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.5" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.5" fill="currentColor" stroke="none"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  swap: '<path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',
  reorder: '<path d="M8 20V4M4 8l4-4 4 4M16 4v16M12 16l4 4 4-4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
  share: '<path d="M12 15V3M7 8l5-5 5 5M5 12v8h14v-8"/>',
  note: '<path d="M5 4h14v16H5zM9 9h6M9 13h6M9 17h3"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>',
  play: '<path d="M8 5.5l11 6.5-11 6.5z"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  flat: '<path d="M5 12h14"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  database: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
};

export function icon(name, className = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `icon ${className}`.trim());
  svg.innerHTML = ICONS[name] || '';
  return svg;
}

/**
 * Verhindert doppeltes Auslösen (z. B. schneller Doppeltipp öffnet sonst zwei Dialoge).
 * Solange die Aktion läuft, werden weitere Aufrufe ignoriert.
 */
export function guard(fn) {
  let busy = false;
  return async (...args) => {
    if (busy) return undefined;
    busy = true;
    try {
      return await fn(...args);
    } finally {
      busy = false;
    }
  };
}

/** Icon-Button mit Pflicht-Beschriftung für Screenreader. */
export function iconButton(name, label, onclick, className = '') {
  return h('button', { type: 'button', class: `icon-btn ${className}`.trim(), 'aria-label': label, title: label, onclick }, icon(name));
}

// ---------- Kopfzeile ----------

/**
 * setHeader({ title, back: '#/vorlagen' | true, actions: [Element] })
 * back: Ziel, falls es keinen App-internen Verlauf gibt (z. B. nach Neuladen).
 */
export function setHeader({ title = '', back = null, actions = [] } = {}) {
  document.getElementById('topbar-title').textContent = title;
  document.title = title ? `${title} · Gym Tracker` : 'Gym Tracker';
  const left = document.getElementById('topbar-left');
  left.replaceChildren();
  if (back) {
    const fallback = typeof back === 'string' ? back : '#/';
    left.append(iconButton('back', 'Zurück', () => goBack(fallback)));
  }
  document.getElementById('topbar-right').replaceChildren(...actions.filter(Boolean));
}

/** Zurück im App-Verlauf; gibt es keinen (z. B. direkt geöffnet), zum Ersatzziel. */
export function goBack(fallback = '#/') {
  if ((history.state?.idx ?? 1) > 1) history.back();
  else replaceRoute(fallback);
}

/**
 * Ersetzt die aktuelle Seite, ohne einen neuen Verlaufseintrag anzulegen.
 * Behält die Verlaufsnummer bei, damit "Zurück" weiterhin korrekt entscheidet.
 */
export function replaceRoute(hash) {
  history.replaceState({ idx: history.state?.idx ?? 1 }, '', hash);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

/** Segment-Umschalter. options: [{ label, value }] */
export function segmented(options, active, onSelect) {
  const buttons = options.map((o) => h('button', {
    type: 'button',
    role: 'tab',
    text: o.label,
    onclick: () => {
      if (o.value === active) return;
      active = o.value;
      mark();
      onSelect(o.value);
    },
  }));
  const mark = () => buttons.forEach((b, i) => {
    const on = options[i].value === active;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  mark();
  return h('div', { class: 'seg', role: 'tablist' }, buttons);
}

// ---------- Bottom-Sheets ----------
// Jedes Sheet legt einen Verlaufseintrag an, damit die Zurück-Taste (Android) es schließt.

const sheetStack = [];
let sheetSeq = 0;

/**
 * Öffnet ein Sheet. `build(close)` liefert den Inhalt; close(wert) schließt es.
 * Das Promise liefert den Wert (oder null bei Abbruch per Hintergrund/Zurück).
 */
export function openSheet(build, { className = '' } = {}) {
  return new Promise((resolve) => {
    const root = document.getElementById('sheet-root');
    const entry = { id: ++sheetSeq, resolve, result: null, closing: false };

    const close = (result = null) => {
      if (entry.closing) return;
      entry.closing = true;
      entry.result = result;
      const isTop = sheetStack[sheetStack.length - 1] === entry;
      if (isTop && history.state?.sheet === entry.id) history.back(); // → popstate → finalize
      else finalizeSheet(entry);
    };

    entry.backdrop = h('div', { class: 'backdrop', onclick: () => close(null) });
    entry.panel = h('div', { class: `sheet ${className}`.trim(), role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'sheet-handle' }),
      build(close),
    );

    // Fokus vom auslösenden Button nehmen, sonst löst "Enter" ihn hinter dem Sheet erneut aus.
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();

    root.append(entry.backdrop, entry.panel);
    sheetStack.push(entry);
    document.body.classList.add('sheet-open');
    history.pushState({ ...(history.state || {}), sheet: entry.id }, '');

    // Erzwingt ein Layout, damit die Einblend-Animation startet.
    entry.panel.getBoundingClientRect();
    entry.backdrop.classList.add('open');
    entry.panel.classList.add('open');

    // Sofort fokussieren (noch innerhalb des Tipps), sonst zeigt iOS keine Tastatur.
    const auto = entry.panel.querySelector('[autofocus]');
    if (auto) {
      auto.focus({ preventScroll: true });
      if (auto.select && auto.dataset.select !== 'false') auto.select();
    }
  });
}

function finalizeSheet(entry) {
  const i = sheetStack.indexOf(entry);
  if (i >= 0) sheetStack.splice(i, 1);
  entry.backdrop.classList.remove('open');
  entry.panel.classList.remove('open');
  setTimeout(() => { entry.backdrop.remove(); entry.panel.remove(); }, 260);
  if (!sheetStack.length) document.body.classList.remove('sheet-open');
  entry.resolve(entry.result);
}

window.addEventListener('popstate', () => {
  const top = sheetStack[sheetStack.length - 1];
  if (!top || history.state?.sheet === top.id) return;
  finalizeSheet(top);
});

/** Schließt alle Sheets ohne Verlaufs-Navigation (z. B. bei Seitenwechsel). */
export function closeAllSheets() {
  while (sheetStack.length) finalizeSheet(sheetStack[sheetStack.length - 1]);
}

export function isSheetOpen() {
  return sheetStack.length > 0;
}

/** Ja/Nein-Abfrage. Liefert true, false oder null (abgebrochen). */
export function confirmDialog({ title, message = '', confirmText = 'OK', cancelText = 'Abbrechen', danger = false }) {
  return openSheet((close) => [
    h('h2', { text: title }),
    message && h('p', { class: 'sheet-text', text: message }),
    h('div', { class: 'sheet-actions' },
      h('button', { type: 'button', class: `btn btn-lg btn-block ${danger ? 'btn-danger-solid' : 'btn-primary'}`, text: confirmText, onclick: () => close(true) }),
      h('button', { type: 'button', class: 'btn btn-lg btn-block', text: cancelText, onclick: () => close(false) }),
    ),
  ]);
}

/** Hinweis mit nur einem Button. */
export function alertDialog({ title, message = '', confirmText = 'OK' }) {
  return openSheet((close) => [
    h('h2', { text: title }),
    message && h('p', { class: 'sheet-text', text: message }),
    h('div', { class: 'sheet-actions' },
      h('button', { type: 'button', class: 'btn btn-lg btn-block btn-primary', text: confirmText, onclick: () => close(true) }),
    ),
  ]);
}

/** Texteingabe. Liefert den getrimmten Text oder null. */
export function promptDialog({ title, message = '', value = '', placeholder = '', confirmText = 'Speichern', multiline = false, allowEmpty = false, maxLength = 200 }) {
  return openSheet((close) => {
    const input = h(multiline ? 'textarea' : 'input', {
      class: multiline ? 'textarea' : 'input',
      value,
      placeholder,
      maxlength: String(maxLength),
      autocapitalize: 'sentences',
      autocomplete: 'off',
      enterkeyhint: multiline ? 'enter' : 'done',
      autofocus: true,
      'data-select': multiline ? 'false' : 'true',
    });
    const submit = h('button', { type: 'submit', class: 'btn btn-lg btn-block btn-primary', text: confirmText });
    const sync = () => { submit.disabled = !allowEmpty && !input.value.trim(); };
    input.addEventListener('input', sync);
    sync();
    return h('form', {
      onsubmit: (e) => {
        e.preventDefault();
        const v = input.value.trim();
        if (v || allowEmpty) close(v);
      },
    },
    h('h2', { text: title }),
    message && h('p', { class: 'sheet-text', text: message }),
    input,
    h('div', { class: 'sheet-actions' },
      submit,
      h('button', { type: 'button', class: 'btn btn-lg btn-block', text: 'Abbrechen', onclick: () => close(null) }),
    ));
  });
}

/** Auswahl aus mehreren Aktionen. options: [{ label, value, icon?, danger? }] */
export function choiceDialog({ title, message = '', options, cancelText = 'Abbrechen' }) {
  return openSheet((close) => [
    title && h('h2', { text: title }),
    message && h('p', { class: 'sheet-text', text: message }),
    h('div', { class: 'choice-list' },
      options.map((o) => h('button', {
        type: 'button',
        class: `btn btn-lg btn-block ${o.danger ? 'btn-danger' : ''}`,
        onclick: () => close(o.value),
      }, o.icon && icon(o.icon), h('span', { text: o.label }))),
    ),
    h('div', { class: 'sheet-actions' },
      h('button', { type: 'button', class: 'btn btn-lg btn-block btn-ghost', text: cancelText, onclick: () => close(null) }),
    ),
  ]);
}

// ---------- Toasts ----------

export function toast(message, { action, onAction, duration = 2800 } = {}) {
  const root = document.getElementById('toast-root');
  root.replaceChildren(); // immer nur ein Hinweis gleichzeitig
  let timer;
  const remove = () => {
    clearTimeout(timer);
    el.classList.add('out');
    setTimeout(() => el.remove(), 220);
  };
  const el = h('div', { class: 'toast', role: 'status' },
    h('span', { class: 'toast-msg', text: message }),
    action && h('button', { type: 'button', class: 'toast-action', text: action, onclick: () => { remove(); onAction?.(); } }),
  );
  root.append(el);
  timer = setTimeout(remove, duration);
  return remove;
}

// ---------- Leerer Zustand ----------

export function emptyState({ iconName = 'info', title, text = '', action = null }) {
  return h('div', { class: 'empty' },
    icon(iconName),
    h('h2', { text: title }),
    text && h('p', { text }),
    action,
  );
}

// ---------- Skripte bei Bedarf laden (z. B. Chart.js) ----------

const scriptCache = new Map();
export function loadScript(src) {
  if (!scriptCache.has(src)) {
    scriptCache.set(src, new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => { scriptCache.delete(src); reject(new Error(`${src} konnte nicht geladen werden.`)); };
      document.head.append(s);
    }));
  }
  return scriptCache.get(src);
}

// ---------- Bildschirmtastatur (iOS) ----------
// iOS verkleinert beim Tippen nur den sichtbaren Bereich. Sheets rutschen um die
// Tastaturhöhe nach oben, damit Eingabefeld und Buttons sichtbar bleiben.

if (window.visualViewport) {
  const vv = window.visualViewport;
  const update = () => {
    const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    document.documentElement.style.setProperty('--kb', `${Math.round(kb)}px`);
  };
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
}
