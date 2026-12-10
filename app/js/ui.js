// Shared UI: icons, bottom sheets (with Android back-button support), toasts, dialogs, form bits.
import { html, useState, useEffect, useRef } from './vendor/preact-htm.js';
import { uid, cls, fmt } from './util.js';

// ---- icons ------------------------------------------------------------------
const ICONS = {
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  down: 'M6 9l6 6 6-6',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13zM20 20l-4.8-4.8',
  star: 'M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z',
  barcode: 'M4 6v12M7 6v12M11 6v12M13 6v12M17 6v12M20 6v12',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  diary: 'M5 5h14M5 10h14M5 15h14M5 20h8',
  fast: 'M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9',
  trends: 'M4 20h16M5 16l4.5-5.5 3.5 3.5 6-8',
  menu: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  drop: 'M12 3.5s6 6.4 6 10.8a6 6 0 0 1-12 0C6 9.9 12 3.5 12 3.5z',
  flame: 'M12 3c1 4 5.5 5.5 5.5 10.5a5.5 5.5 0 0 1-11 0c0-2.8 1.7-4.5 2.8-5.5 0 2.2 1 3.4 2.2 3.4 0-3.2-1-5.6.5-8.4z',
  pulse: 'M3 12h4l2.2-5.5L13.5 18l2.2-6H21',
  note: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  upload: 'M12 16V5M7 10l5-5 5 5M5 20h14',
  user: 'M12 12a4 4 0 1 0 0-8a4 4 0 1 0 0 8zM4 21c1-4 4.5-6 8-6s7 2 8 6',
  target: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16zM12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z',
  apple: 'M12 7.5c-1.2-1.8-3.2-2.6-5-1.8-3 1.4-3.1 5.8-1.2 9.6 1.6 3.2 3.7 5 6.2 3.9 2.5 1.1 4.6-.7 6.2-3.9 1.9-3.8 1.8-8.2-1.2-9.6-1.8-.8-3.8 0-5 1.8zM12 7.5c0-2 1-3.6 3-4.5',
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  info: 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17zM12 11v5.5M12 7.8v.4',
  copy: 'M9 9h11v11H9zM5 15V4h11',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  clock: 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17zM12 7.5V12l3 2',
};

export function Icon({ name, size = 22, filled = false, title }) {
  return html`<svg class="icon" width=${size} height=${size} viewBox="0 0 24 24" aria-hidden=${title ? undefined : 'true'}
      fill=${filled ? 'currentColor' : 'none'} stroke="currentColor" stroke-width=${name === 'more' ? 3.2 : 2}
      stroke-linecap="round" stroke-linejoin="round">
    ${title ? html`<title>${title}</title>` : null}
    <path d=${ICONS[name] || ''} />
  </svg>`;
}

// ---- sheets -------------------------------------------------------------------
// Every open sheet pushes a history entry, so the Android back gesture closes the
// top sheet instead of leaving the app.
let sheets = [];
const sheetListeners = new Set();
const emitSheets = () => sheetListeners.forEach((fn) => fn(sheets));

let skipPops = 0;
let popWaiter = null;
let backQueue = Promise.resolve();

function goBack(steps) {
  return new Promise((resolve) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      resolve();
    };
    skipPops++;
    popWaiter = finish;
    history.go(-steps);
    setTimeout(() => {
      if (!finished) {
        skipPops = Math.max(0, skipPops - 1);
        finish();
      }
    }, 1000);
  });
}

window.addEventListener('popstate', () => {
  if (skipPops > 0) {
    skipPops--;
    const w = popWaiter;
    popWaiter = null;
    w?.();
    return;
  }
  if (sheets.length) {
    const top = sheets[sheets.length - 1];
    sheets = sheets.slice(0, -1);
    emitSheets();
    top.resolve(undefined);
  }
});

/**
 * Open a sheet. `render` returns the sheet body (usually a component vnode).
 * Resolves with the value passed to closeSheet(), or undefined when dismissed.
 * opts: { title, full: true for a full-screen page, dialog: true for a small centered dialog }
 */
export async function openSheet(render, opts = {}) {
  await backQueue;
  return new Promise((resolve) => {
    const sheet = { id: uid(), render, resolve, ...opts };
    sheets = [...sheets, sheet];
    emitSheets();
    history.pushState({ dvSheet: sheet.id }, '');
  });
}

/** Close the top sheet (or the top `count` sheets), resolving the top one with `value`. */
export function closeSheet(value, count = 1) {
  const n = Math.min(count, sheets.length);
  if (!n) return;
  const closing = sheets.slice(sheets.length - n);
  sheets = sheets.slice(0, sheets.length - n);
  emitSheets();
  closing.reverse().forEach((s, i) => s.resolve(i === 0 ? value : undefined));
  backQueue = backQueue.then(() => goBack(n));
}

export function closeAllSheets() {
  closeSheet(undefined, sheets.length);
  return backQueue;
}

export function SheetHost() {
  const [list, setList] = useState(sheets);
  useEffect(() => {
    sheetListeners.add(setList);
    return () => sheetListeners.delete(setList);
  }, []);
  useEffect(() => {
    document.body.classList.toggle('has-sheet', list.length > 0);
  }, [list.length]);
  return list.map((s, i) => html`<${SheetFrame} key=${s.id} sheet=${s} top=${i === list.length - 1} />`);
}

function SheetFrame({ sheet, top }) {
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const auto = el.querySelector('[data-autofocus]');
    (auto || el).focus({ preventScroll: true });
  }, []);
  const onKey = (e) => {
    if (e.key === 'Escape' && top) {
      e.stopPropagation();
      closeSheet();
    }
  };
  const kind = sheet.full ? 'is-full' : sheet.dialog ? 'is-dialog' : 'is-bottom';
  return html`<div class=${cls('sheet-layer', kind, !top && 'is-under')} onKeyDown=${onKey}>
    <div class="sheet-backdrop" onClick=${() => top && closeSheet()}></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label=${sheet.title || 'Dialog'} tabindex="-1" ref=${ref}>
      ${sheet.render()}
    </div>
  </div>`;
}

export function SheetHeader({ title, sub, actions, back = false }) {
  return html`<header class="sheet-head">
    <button class="icon-btn" onClick=${() => closeSheet()} aria-label=${back ? 'Back' : 'Close'}>
      <${Icon} name=${back ? 'left' : 'close'} />
    </button>
    <div class="sheet-title">
      <h2>${title}</h2>
      ${sub ? html`<p class="muted small">${sub}</p>` : null}
    </div>
    <div class="sheet-actions">${actions}</div>
  </header>`;
}

// ---- dialogs ------------------------------------------------------------------
export function confirmDialog(title, message, { confirmLabel = 'OK', cancelLabel = 'Cancel', danger = false } = {}) {
  return openSheet(
    () => html`<div class="dialog">
      <h2>${title}</h2>
      ${message ? html`<p>${message}</p>` : null}
      <div class="dialog-actions">
        <button class="btn ghost" onClick=${() => closeSheet(false)}>${cancelLabel}</button>
        <button class=${cls('btn', danger ? 'danger' : 'primary')} data-autofocus onClick=${() => closeSheet(true)}>${confirmLabel}</button>
      </div>
    </div>`,
    { dialog: true, title }
  ).then((v) => v === true);
}

/** Pick one of several actions. options: [{ label, value, icon?, danger? }] */
export function chooseAction(title, options) {
  return openSheet(
    () => html`<div class="action-sheet">
      ${title ? html`<h2 class="action-title">${title}</h2>` : null}
      ${options.map(
        (o) => html`<button class=${cls('action-item', o.danger && 'is-danger')} onClick=${() => closeSheet(o.value)}>
          ${o.icon ? html`<${Icon} name=${o.icon} />` : null}<span>${o.label}</span>
          ${o.hint ? html`<span class="muted small action-hint">${o.hint}</span>` : null}
        </button>`
      )}
    </div>`,
    { title: title || 'Choose' }
  );
}

// ---- toasts -------------------------------------------------------------------
let toastState = null;
const toastListeners = new Set();
let toastTimer;
export function toast(message, { action, duration = 4000 } = {}) {
  clearTimeout(toastTimer);
  toastState = { id: uid(), message, action };
  toastListeners.forEach((fn) => fn(toastState));
  toastTimer = setTimeout(() => {
    toastState = null;
    toastListeners.forEach((fn) => fn(null));
  }, duration);
}

export function ToastHost() {
  const [t, setT] = useState(toastState);
  useEffect(() => {
    toastListeners.add(setT);
    return () => toastListeners.delete(setT);
  }, []);
  return html`<div class="toast-region" role="status" aria-live="polite">
    ${t
      ? html`<div class="toast" key=${t.id}>
          <span>${t.message}</span>
          ${t.action
            ? html`<button class="toast-action" onClick=${() => {
                toastState = null;
                toastListeners.forEach((fn) => fn(null));
                t.action.fn();
              }}>${t.action.label}</button>`
            : null}
        </div>`
      : null}
  </div>`;
}

// ---- form pieces ----------------------------------------------------------------
export function Field({ label, hint, children, inline = false }) {
  return html`<label class=${cls('field', inline && 'is-inline')}>
    <span class="field-label">${label}</span>
    ${children}
    ${hint ? html`<span class="field-hint">${hint}</span>` : null}
  </label>`;
}

export function NumInput({ value, onValue, placeholder, unit, autofocus, label, min, ...rest }) {
  return html`<span class="num-input">
    <input type="text" inputmode="decimal" autocomplete="off" value=${value ?? ''} placeholder=${placeholder ?? ''}
      aria-label=${label} data-autofocus=${autofocus ? '' : undefined}
      onInput=${(e) => onValue(e.currentTarget.value)} onFocus=${(e) => e.currentTarget.select()} ...${rest} />
    ${unit ? html`<span class="num-unit">${unit}</span>` : null}
  </span>`;
}

export function Segmented({ options, value, onChange, label, small = false }) {
  return html`<div class=${cls('segmented', small && 'is-small')} role="radiogroup" aria-label=${label}>
    ${options.map(
      (o) => html`<button type="button" role="radio" aria-checked=${o.value === value}
        class=${cls('seg', o.value === value && 'is-on')} onClick=${() => onChange(o.value)}>${o.label}</button>`
    )}
  </div>`;
}

export function Toggle({ checked, onChange, label, hint }) {
  return html`<label class="toggle-row">
    <span><span class="toggle-label">${label}</span>${hint ? html`<span class="field-hint">${hint}</span>` : null}</span>
    <input type="checkbox" role="switch" class="switch" checked=${checked} onChange=${(e) => onChange(e.currentTarget.checked)} />
  </label>`;
}

/** Progress bar for an amount against a target; color is a CSS color var name. */
export function Bar({ value, target, color, state }) {
  const denom = target?.min || target?.max || 0;
  const pct = denom ? Math.min(1, (value || 0) / denom) : 0;
  return html`<span class=${cls('bar', state && `is-${state}`)} aria-hidden="true">
    <span class="bar-fill" style=${`width:${(pct * 100).toFixed(1)}%;${color ? `background:var(--${color})` : ''}`}></span>
  </span>`;
}

export function Empty({ title, children, action }) {
  return html`<div class="empty">
    <p class="empty-title">${title}</p>
    ${children ? html`<p class="muted">${children}</p>` : null}
    ${action || null}
  </div>`;
}

export function Kcal({ value }) {
  return html`<span class="num">${fmt(value, 0)}</span>`;
}
