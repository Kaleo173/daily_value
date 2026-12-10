// App-wide state: the loaded profile/targets context, plus hooks that re-run when data changes.
import { useState, useEffect, useRef } from './vendor/preact-htm.js';
import * as db from './db.js';
import { DEFAULT_PROFILE, energyPlan, computeTargets } from './profile.js';

// ---- data version: bumps on every write so views can refetch --------------
let version = 0;
const versionListeners = new Set();
db.onChange((stores) => {
  version++;
  for (const fn of versionListeners) fn(version);
  if (stores.includes('kv') || stores.includes('bio')) refreshCtx();
});

export function useVersion() {
  const [v, setV] = useState(version);
  useEffect(() => {
    versionListeners.add(setV);
    return () => versionListeners.delete(setV);
  }, []);
  return v;
}

/** Run an async loader whenever deps change; keeps the previous data while reloading. */
export function useAsync(fn, deps) {
  const [state, setState] = useState({ loading: true, data: undefined, error: null });
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    fn()
      .then((data) => alive && setState({ loading: false, data, error: null }))
      .catch((error) => {
        console.error(error);
        if (alive) setState((s) => ({ ...s, loading: false, error }));
      });
    return () => {
      alive = false;
    };
  }, deps);
  return state;
}

/** Re-render every `ms` while mounted (used by live timers). */
export function useTick(ms = 1000, enabled = true) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [ms, enabled]);
}

export function usePrevious(value) {
  const ref = useRef();
  useEffect(() => {
    ref.current = value;
  });
  return ref.current;
}

// ---- context: profile, targets, favorites --------------------------------
let ctx = null;
const ctxListeners = new Set();

async function latestWeightKg() {
  const rows = await db.bioOfType('weight');
  if (!rows.length) return null;
  rows.sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  return rows[rows.length - 1].value;
}

export async function refreshCtx() {
  const [profileRaw, overrides, favorites, foodStats, lastW] = await Promise.all([
    db.kv.get('profile'),
    db.kv.get('targetOverrides'),
    db.kv.get('favorites'),
    db.kv.get('foodStats'),
    latestWeightKg(),
  ]);
  const profile = {
    ...DEFAULT_PROFILE,
    ...(profileRaw || {}),
    units: { ...DEFAULT_PROFILE.units, ...(profileRaw?.units || {}) },
  };
  const weightKg = lastW ?? profile.weightKg;
  const plan = energyPlan(profile, weightKg);
  ctx = {
    profile,
    weightKg,
    weightFromLog: lastW != null,
    plan,
    overrides: overrides || {},
    targets: computeTargets(profile, weightKg, overrides || {}, plan.target),
    favorites: new Set(favorites || []),
    foodStats: foodStats || {},
  };
  applyTheme(profile.theme);
  for (const fn of ctxListeners) fn(ctx);
  return ctx;
}

export const getCtx = () => ctx;

export function useCtx() {
  const [c, setC] = useState(ctx);
  useEffect(() => {
    ctxListeners.add(setC);
    if (ctx !== c) setC(ctx);
    return () => ctxListeners.delete(setC);
  }, []);
  return c;
}

export async function saveProfile(patch) {
  const next = { ...ctx.profile, ...patch };
  await db.kv.set('profile', next);
  return next;
}

export async function toggleFavorite(key) {
  const favs = new Set(ctx.favorites);
  favs.has(key) ? favs.delete(key) : favs.add(key);
  await db.kv.set('favorites', [...favs]);
  return favs.has(key);
}

/** Remember how a food was last logged so it ranks higher and pre-fills next time. */
export async function recordFoodUse(food, qty, portionLabel) {
  const stats = { ...(ctx.foodStats || {}) };
  const prev = stats[food.key] || { count: 0 };
  stats[food.key] = { count: prev.count + 1, last: Date.now(), name: food.name, qty, portion: portionLabel };
  // Keep the map from growing forever.
  const keys = Object.keys(stats);
  if (keys.length > 800) {
    keys.sort((a, b) => stats[a].last - stats[b].last);
    for (const k of keys.slice(0, keys.length - 800)) delete stats[k];
  }
  await db.kv.set('foodStats', stats);
}

export function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else delete root.dataset.theme;
  const dark = theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1d201d' : '#ffffff');
}
