// Small shared helpers: dates, numbers, ids, files.

export const pad = (n) => String(n).padStart(2, '0');

/** Local calendar date as YYYY-MM-DD (never UTC, so late-evening entries stay on the right day). */
export function toISODate(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export const todayISO = () => toISODate(new Date());

export function parseISODate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso, n) {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** Inclusive list of ISO dates ending at `endIso`, oldest first. */
export function dateRange(endIso, days) {
  const out = [];
  for (let i = days - 1; i >= 0; i--) out.push(addDays(endIso, -i));
  return out;
}

export function isValidISODate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(parseISODate(s).getTime());
}

export function formatDay(iso, { weekday = 'long' } = {}) {
  const t = todayISO();
  if (iso === t) return 'Today';
  if (iso === addDays(t, -1)) return 'Yesterday';
  if (iso === addDays(t, 1)) return 'Tomorrow';
  const d = parseISODate(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { weekday, month: 'short', day: 'numeric', year: sameYear ? undefined : 'numeric' });
}

export function formatShortDate(iso) {
  return parseISODate(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatTime(ms) {
  return new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function formatDateTime(ms) {
  const d = new Date(ms);
  const iso = toISODate(d);
  return `${formatDay(iso, { weekday: 'short' })}, ${formatTime(ms)}`;
}

/** "9:30 PM" today, otherwise "yesterday, 9:30 PM" or "Tue, Dec 8, 9:30 PM" (for mid-sentence use). */
export function formatWhen(ms) {
  const iso = toISODate(new Date(ms));
  if (iso === todayISO()) return formatTime(ms);
  const day = formatDay(iso, { weekday: 'short' });
  return `${day === 'Yesterday' ? 'yesterday' : day}, ${formatTime(ms)}`;
}

/** 14:22:07 style clock for elapsed time. */
export function formatClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** "14 h 22 m" style duration. */
export function formatDuration(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(m / 60);
  if (h === 0) return `${m} m`;
  return `${h} h ${pad(m % 60)} m`;
}

export const HOUR = 3600 * 1000;

/** Value for <input type="datetime-local"> from epoch ms. */
export function toLocalInput(ms) {
  const d = new Date(ms);
  return `${toISODate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function fromLocalInput(s) {
  const t = new Date(s).getTime();
  return Number.isNaN(t) ? null : t;
}

export function nowTimeHM() {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const nf = new Map();
/** Locale number formatting with a fixed number of decimals. */
export function fmt(n, dp = 0) {
  if (n == null || Number.isNaN(n)) return '–';
  let f = nf.get(dp);
  if (!f) {
    f = new Intl.NumberFormat(undefined, { minimumFractionDigits: 0, maximumFractionDigits: dp });
    nf.set(dp, f);
  }
  return f.format(n);
}

/** Pick sensible decimals for an amount the user typed or a serving size. */
export function fmtAmount(n) {
  if (n == null) return '';
  const a = Math.abs(n);
  return fmt(n, a >= 100 ? 0 : a >= 10 ? 1 : 2);
}

export function parseNum(v) {
  if (v == null) return null;
  const s = String(v).trim().replace(',', '.');
  if (s === '') return null;
  // Accept simple fractions like "1/2" or "1 1/2"
  const frac = s.match(/^(\d+)\s+(\d+)\/(\d+)$/) || s.match(/^()(\d+)\/(\d+)$/);
  if (frac) {
    const whole = frac[1] ? Number(frac[1]) : 0;
    return whole + Number(frac[2]) / Number(frac[3]);
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export function downloadFile(name, text, mime = 'application/json') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function pickFile(accept) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files[0] || null);
    input.click();
  });
}

export function cls(...parts) {
  return parts.filter(Boolean).join(' ');
}

/** Default meal slot for the current time of day (0 breakfast, 1 lunch, 2 dinner, 3 snacks). */
export function mealForNow() {
  const h = new Date().getHours() + new Date().getMinutes() / 60;
  if (h < 10.5) return 0;
  if (h < 15) return 1;
  if (h < 20.5) return 2;
  return 3;
}
