// Food sources: the bundled USDA database, the user's own foods and recipes,
// and Open Food Facts for packaged products (online only).
import * as db from './db.js';
import { rowToMap, addInto } from './nutrients.js';
import { getCtx } from './store.js';

// ---- bundled USDA database --------------------------------------------------
let usdaPromise = null;
let usda = null; // { rows, byId, sources, categories, index }

export function loadUsda() {
  if (!usdaPromise) {
    usdaPromise = fetch('data/foods.json')
      .then((r) => {
        if (!r.ok) throw new Error(`Food database failed to load (HTTP ${r.status}).`);
        return r.json();
      })
      .then((j) => {
        const byId = new Map();
        for (const row of j.foods) byId.set(row[0], row);
        usda = { rows: j.foods, byId, sources: j.sources, categories: j.categories, index: null };
        return usda;
      })
      .catch((e) => {
        usdaPromise = null;
        throw e;
      });
  }
  return usdaPromise;
}

function usdaFood(row) {
  const [id, name, src, cat, values, portions] = row;
  return {
    key: `usda:${id}`,
    type: 'usda',
    name,
    source: usda.sources[src],
    category: usda.categories[cat],
    n: rowToMap(values),
    portions: portions.map(([label, g]) => ({ label, g })),
  };
}

// ---- built-ins ------------------------------------------------------------------
export const WATER = {
  key: 'builtin:water',
  type: 'builtin',
  name: 'Water',
  n: { water: 100 },
  portions: [
    { label: '1 glass (250 ml)', g: 250 },
    { label: '1 cup (8 fl oz)', g: 237 },
    { label: '1 bottle (500 ml)', g: 500 },
  ],
};

// ---- lookup -------------------------------------------------------------------
export async function getFood(key) {
  if (key === WATER.key) return WATER;
  if (key.startsWith('usda:')) {
    await loadUsda();
    const row = usda.byId.get(Number(key.slice(5)));
    return row ? usdaFood(row) : null;
  }
  return (await db.get('foods', key)) || null;
}

export function sourceLabel(food) {
  if (food.type === 'usda') return food.source;
  if (food.type === 'off') return 'Open Food Facts';
  if (food.type === 'recipe') return 'Your recipe';
  if (food.type === 'builtin') return 'Built in';
  return 'Your food';
}

// ---- search ---------------------------------------------------------------------
const WORD_SPLIT = /[^a-z0-9%]+/;

function normalizeToken(t) {
  if (t.length > 4 && t.endsWith('ies')) return t.slice(0, -3) + 'y';
  if (t.length > 3 && t.endsWith('es') && !t.endsWith('ses')) return t.slice(0, -2);
  if (t.length > 3 && t.endsWith('s') && !t.endsWith('ss')) return t.slice(0, -1);
  return t;
}

function tokenize(q) {
  return q.toLowerCase().split(WORD_SPLIT).filter(Boolean).map(normalizeToken);
}

function indexName(name) {
  const lower = name.toLowerCase();
  return {
    w: lower.split(WORD_SPLIT).filter(Boolean),
    // The main noun is the text before the first comma: "Banana" in "Banana, raw".
    head: lower.split(',')[0].split(WORD_SPLIT).filter(Boolean),
    generic: /(^|, )(raw|nfs|plain|whole|brewed|cooked)(,|$)/.test(lower),
  };
}

function buildIndex() {
  usda.index = usda.rows.map((row) => indexName(row[1]));
}

/**
 * Score how well a name matches the query tokens (lower is better), or null for no match.
 * Every token must prefix-match some word.
 */
function score(ix, tokens) {
  const words = ix.w;
  let s = 0;
  for (const t of tokens) {
    let best = -1;
    for (let i = 0; i < words.length; i++) {
      if (words[i].startsWith(t)) {
        best = i;
        if (words[i] === t || words[i] === t + 's' || words[i] === t + 'es') s -= 1.5;
        break;
      }
    }
    if (best < 0) return null;
    s += best * 1.6;
  }
  s += words.length * 0.45;
  // The query names the food itself ("banana" -> "Banana, raw"), not something made with it ("Banana chips").
  if (ix.head.every((hw) => tokens.some((t) => hw.startsWith(t) && hw.length <= t.length + 2))) s -= 2;
  if (ix.generic) s -= 0.6;
  return s;
}

export function summarize(food) {
  return {
    key: food.key,
    name: food.name,
    brand: food.brand || '',
    type: food.type,
    sub: food.brand || sourceLabel(food),
    kcal100: food.n?.kcal,
  };
}

let userFoodsCache = null;
let userFoodsVersion = -1;
let dbVersion = 0;
db.onChange((stores) => {
  if (stores.includes('foods')) dbVersion++;
});

export async function userFoods() {
  if (userFoodsVersion !== dbVersion || !userFoodsCache) {
    userFoodsCache = await db.getAll('foods');
    userFoodsVersion = dbVersion;
  }
  return userFoodsCache;
}

/** Search the bundled database and the user's foods. Returns summaries, best first. */
export async function searchFoods(query, { limit = 60 } = {}) {
  const tokens = tokenize(query);
  if (!tokens.length) return [];
  await loadUsda();
  if (!usda.index) buildIndex();
  const stats = getCtx()?.foodStats || {};
  const favs = getCtx()?.favorites || new Set();

  const hits = [];
  const mine = await userFoods();
  for (const f of mine) {
    const ix = indexName(f.name);
    ix.w.push(...(f.brand || '').toLowerCase().split(WORD_SPLIT).filter(Boolean));
    const s = score(ix, tokens);
    if (s != null) hits.push({ s: s - 6 - boost(f.key, stats, favs), food: f });
  }
  const idx = usda.index;
  for (let i = 0; i < idx.length; i++) {
    const s = score(idx[i], tokens);
    if (s == null) continue;
    const row = usda.rows[i];
    let adj = s - boost(`usda:${row[0]}`, stats, favs);
    // Brand-name entries from SR Legacy ("McDONALD'S, ...") are rarely what people mean.
    if (/^[A-Z][A-Z'&.\- ]{2,}[,\s]/.test(row[1])) adj += 3;
    hits.push({ s: adj, row });
  }
  hits.sort((a, b) => a.s - b.s);
  return hits.slice(0, limit).map((h) => (h.food ? summarize(h.food) : summarize(usdaFood(h.row))));
}

function boost(key, stats, favs) {
  const st = stats[key];
  let b = 0;
  if (st) b += 4 + Math.min(4, Math.log2(1 + st.count));
  if (favs.has(key)) b += 3;
  return b;
}

/** Recently logged foods, newest first. */
export function recentFoods(limit = 40) {
  const stats = getCtx()?.foodStats || {};
  return Object.entries(stats)
    .sort((a, b) => b[1].last - a[1].last)
    .slice(0, limit)
    .map(([key, st]) => ({ key, name: st.name, sub: st.portion ? `Last: ${st.qty} × ${st.portion}` : '', type: key.split(':')[0] }));
}

export async function favoriteFoods() {
  const favs = [...(getCtx()?.favorites || [])];
  const foods = await Promise.all(favs.map(getFood));
  return foods.filter(Boolean).map(summarize).sort((a, b) => a.name.localeCompare(b.name));
}

// ---- Open Food Facts ------------------------------------------------------------
const OFF = 'https://world.openfoodfacts.org';
const OFF_FIELDS = 'code,product_name,brands,nutriments,serving_size,serving_quantity';

const G = 1, MG = 1000, UG = 1e6; // OFF stores *_100g values in grams
const OFF_MAP = [
  ['prot', 'proteins', G], ['carb', 'carbohydrates', G], ['fat', 'fat', G], ['fiber', 'fiber', G],
  ['sugar', 'sugars', G], ['starch', 'starch', G], ['sat', 'saturated-fat', G], ['trans', 'trans-fat', G],
  ['mono', 'monounsaturated-fat', G], ['poly', 'polyunsaturated-fat', G], ['o3', 'omega-3-fat', G],
  ['o6', 'omega-6-fat', G], ['cholest', 'cholesterol', MG], ['na', 'sodium', MG], ['k', 'potassium', MG],
  ['ca', 'calcium', MG], ['fe', 'iron', MG], ['mg', 'magnesium', MG], ['zn', 'zinc', MG], ['p', 'phosphorus', MG],
  ['cu', 'copper', MG], ['mn', 'manganese', MG], ['se', 'selenium', UG], ['vitA', 'vitamin-a', UG],
  ['vitC', 'vitamin-c', MG], ['vitD', 'vitamin-d', UG], ['vitE', 'vitamin-e', MG], ['vitK', 'vitamin-k', UG],
  ['b1', 'vitamin-b1', MG], ['b2', 'vitamin-b2', MG], ['b3', 'vitamin-pp', MG], ['b5', 'pantothenic-acid', MG],
  ['b6', 'vitamin-b6', MG], ['b12', 'vitamin-b12', UG], ['folate', 'vitamin-b9', UG], ['caf', 'caffeine', MG],
];

export function offToFood(p) {
  if (!p || !p.product_name) return null;
  const nm = p.nutriments || {};
  let kcal = nm['energy-kcal_100g'];
  if (kcal == null && nm['energy_100g'] != null) kcal = nm['energy_100g'] / 4.184;
  if (kcal == null || !Number.isFinite(Number(kcal))) return null;
  const n = { kcal: Number(kcal) };
  for (const [key, off, mult] of OFF_MAP) {
    const v = Number(nm[`${off}_100g`]);
    if (nm[`${off}_100g`] !== undefined && nm[`${off}_100g`] !== '' && Number.isFinite(v)) n[key] = v * mult;
  }
  const portions = [];
  const sq = Number(p.serving_quantity);
  if (sq > 0) portions.push({ label: p.serving_size ? `1 serving (${p.serving_size})` : '1 serving', g: sq });
  return {
    key: `off:${p.code}`,
    type: 'off',
    name: p.product_name.trim(),
    brand: (p.brands || '').split(',')[0].trim(),
    barcode: p.code,
    n,
    portions,
  };
}

async function offFetch(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Open Food Facts answered with HTTP ${r.status}.`);
    return await r.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Open Food Facts took too long to answer. Try again.');
    if (e instanceof TypeError) throw new Error('No connection. Packaged-food search needs the internet.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export async function searchOFF(query) {
  const url = `${OFF}/cgi/search.pl?search_terms=${encodeURIComponent(query)}&search_simple=1&action=process&json=1&page_size=30&fields=${OFF_FIELDS}`;
  const j = await offFetch(url);
  return (j?.products || []).map(offToFood).filter(Boolean);
}

export async function lookupBarcode(code) {
  const cached = await db.get('foods', `off:${code}`);
  if (cached) return cached;
  const mine = (await userFoods()).find((f) => f.barcode === code);
  if (mine) return mine;
  const j = await offFetch(`${OFF}/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`);
  if (!j || j.status !== 1) return null;
  return offToFood(j.product);
}

/** Packaged foods are copied into the local store when logged, so they work offline later. */
export async function rememberFood(food) {
  if (food.type === 'off') {
    const existing = await db.get('foods', food.key);
    if (!existing) await db.put('foods', { ...food, savedAt: Date.now() });
  }
}

// ---- recipes ------------------------------------------------------------------------
/** Recompute a recipe's per-100 g nutrients and serving portion from its ingredients. */
export function finalizeRecipe(recipe) {
  const total = {};
  let grams = 0;
  for (const ing of recipe.ingredients) {
    addInto(total, ing.n, ing.grams);
    grams += ing.grams;
  }
  const n = {};
  if (grams > 0) for (const k in total) n[k] = (total[k] / grams) * 100;
  const servings = Math.max(1, recipe.servings || 1);
  return {
    ...recipe,
    type: 'recipe',
    n,
    totalGrams: grams,
    portions: grams > 0 ? [{ label: '1 serving', g: grams / servings }, { label: 'whole recipe', g: grams }] : [],
    updatedAt: Date.now(),
  };
}

/** Units offered for every food on top of its own portions. */
export function portionsFor(food) {
  const list = [...(food.portions || [])];
  list.push({ label: 'g', g: 1 }, { label: 'oz', g: 28.3495 }, { label: '100 g', g: 100 });
  return list;
}
