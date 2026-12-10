// Nutrient definitions and arithmetic. Amounts are always stored per 100 g of food.

// Order of values in data/foods.json. Keep in sync with tools/build_food_db.py (DIRECT).
export const DB_KEYS = [
  'kcal', 'prot', 'fat', 'carb', 'fiber', 'sugar', 'starch', 'alc', 'caf', 'water',
  'sat', 'mono', 'poly', 'trans', 'cholest', 'o3', 'o6',
  'vitA', 'vitC', 'vitD', 'vitE', 'vitK', 'b1', 'b2', 'b3', 'b5', 'b6', 'folate', 'b12', 'choline',
  'ca', 'cu', 'fe', 'mg', 'mn', 'p', 'k', 'se', 'na', 'zn',
  'trp', 'thr', 'ile', 'leu', 'lys', 'met', 'cys', 'phe', 'tyr', 'val', 'his',
];

export const GROUPS = ['General', 'Carbohydrates', 'Lipids', 'Protein', 'Vitamins', 'Minerals'];

// dp = decimals shown; sub = indented under the row above it on the label.
export const NUTRIENTS = [
  { k: 'kcal', name: 'Energy', unit: 'kcal', group: 'General', dp: 0 },
  { k: 'water', name: 'Water', unit: 'g', group: 'General', dp: 0 },
  { k: 'alc', name: 'Alcohol', unit: 'g', group: 'General', dp: 1 },
  { k: 'caf', name: 'Caffeine', unit: 'mg', group: 'General', dp: 0 },

  { k: 'carb', name: 'Carbs', unit: 'g', group: 'Carbohydrates', dp: 1 },
  { k: 'netcarb', name: 'Net carbs', unit: 'g', group: 'Carbohydrates', dp: 1, sub: true, derived: true },
  { k: 'fiber', name: 'Fiber', unit: 'g', group: 'Carbohydrates', dp: 1, sub: true },
  { k: 'starch', name: 'Starch', unit: 'g', group: 'Carbohydrates', dp: 1, sub: true },
  { k: 'sugar', name: 'Sugars', unit: 'g', group: 'Carbohydrates', dp: 1, sub: true },

  { k: 'fat', name: 'Fat', unit: 'g', group: 'Lipids', dp: 1 },
  { k: 'sat', name: 'Saturated', unit: 'g', group: 'Lipids', dp: 1, sub: true },
  { k: 'mono', name: 'Monounsaturated', unit: 'g', group: 'Lipids', dp: 1, sub: true },
  { k: 'poly', name: 'Polyunsaturated', unit: 'g', group: 'Lipids', dp: 1, sub: true },
  { k: 'o3', name: 'Omega-3', unit: 'g', group: 'Lipids', dp: 2, sub: true },
  { k: 'o6', name: 'Omega-6', unit: 'g', group: 'Lipids', dp: 1, sub: true },
  { k: 'trans', name: 'Trans fat', unit: 'g', group: 'Lipids', dp: 2, sub: true },
  { k: 'cholest', name: 'Cholesterol', unit: 'mg', group: 'Lipids', dp: 0 },

  { k: 'prot', name: 'Protein', unit: 'g', group: 'Protein', dp: 1 },
  { k: 'his', name: 'Histidine', unit: 'g', group: 'Protein', dp: 2, sub: true, amino: true },
  { k: 'ile', name: 'Isoleucine', unit: 'g', group: 'Protein', dp: 2, sub: true, amino: true },
  { k: 'leu', name: 'Leucine', unit: 'g', group: 'Protein', dp: 2, sub: true, amino: true },
  { k: 'lys', name: 'Lysine', unit: 'g', group: 'Protein', dp: 2, sub: true, amino: true },
  { k: 'met', name: 'Methionine', unit: 'g', group: 'Protein', dp: 2, sub: true, amino: true },
  { k: 'cys', name: 'Cystine', unit: 'g', group: 'Protein', dp: 2, sub: true, amino: true },
  { k: 'phe', name: 'Phenylalanine', unit: 'g', group: 'Protein', dp: 2, sub: true, amino: true },
  { k: 'tyr', name: 'Tyrosine', unit: 'g', group: 'Protein', dp: 2, sub: true, amino: true },
  { k: 'thr', name: 'Threonine', unit: 'g', group: 'Protein', dp: 2, sub: true, amino: true },
  { k: 'trp', name: 'Tryptophan', unit: 'g', group: 'Protein', dp: 2, sub: true, amino: true },
  { k: 'val', name: 'Valine', unit: 'g', group: 'Protein', dp: 2, sub: true, amino: true },

  { k: 'b1', name: 'B1 (thiamine)', unit: 'mg', group: 'Vitamins', dp: 2 },
  { k: 'b2', name: 'B2 (riboflavin)', unit: 'mg', group: 'Vitamins', dp: 2 },
  { k: 'b3', name: 'B3 (niacin)', unit: 'mg', group: 'Vitamins', dp: 1 },
  { k: 'b5', name: 'B5 (pantothenic acid)', unit: 'mg', group: 'Vitamins', dp: 2 },
  { k: 'b6', name: 'B6 (pyridoxine)', unit: 'mg', group: 'Vitamins', dp: 2 },
  { k: 'b12', name: 'B12 (cobalamin)', unit: 'µg', group: 'Vitamins', dp: 2 },
  { k: 'folate', name: 'Folate', unit: 'µg', group: 'Vitamins', dp: 0 },
  { k: 'vitA', name: 'Vitamin A', unit: 'µg', group: 'Vitamins', dp: 0 },
  { k: 'vitC', name: 'Vitamin C', unit: 'mg', group: 'Vitamins', dp: 1 },
  { k: 'vitD', name: 'Vitamin D', unit: 'µg', group: 'Vitamins', dp: 1 },
  { k: 'vitE', name: 'Vitamin E', unit: 'mg', group: 'Vitamins', dp: 1 },
  { k: 'vitK', name: 'Vitamin K', unit: 'µg', group: 'Vitamins', dp: 1 },
  { k: 'choline', name: 'Choline', unit: 'mg', group: 'Vitamins', dp: 0 },

  { k: 'ca', name: 'Calcium', unit: 'mg', group: 'Minerals', dp: 0 },
  { k: 'cu', name: 'Copper', unit: 'mg', group: 'Minerals', dp: 2 },
  { k: 'fe', name: 'Iron', unit: 'mg', group: 'Minerals', dp: 1 },
  { k: 'mg', name: 'Magnesium', unit: 'mg', group: 'Minerals', dp: 0 },
  { k: 'mn', name: 'Manganese', unit: 'mg', group: 'Minerals', dp: 2 },
  { k: 'p', name: 'Phosphorus', unit: 'mg', group: 'Minerals', dp: 0 },
  { k: 'k', name: 'Potassium', unit: 'mg', group: 'Minerals', dp: 0 },
  { k: 'se', name: 'Selenium', unit: 'µg', group: 'Minerals', dp: 1 },
  { k: 'na', name: 'Sodium', unit: 'mg', group: 'Minerals', dp: 0 },
  { k: 'zn', name: 'Zinc', unit: 'mg', group: 'Minerals', dp: 1 },
];

export const BY_KEY = Object.fromEntries(NUTRIENTS.map((n) => [n.k, n]));

// Nutrients offered in the custom-food form, in Nutrition Facts order.
export const LABEL_FIELDS = ['kcal', 'fat', 'sat', 'trans', 'cholest', 'na', 'carb', 'fiber', 'sugar', 'prot', 'vitD', 'ca', 'fe', 'k'];

/** Turn a foods.json value row into a { key: per100g } map (missing values stay missing). */
export function rowToMap(values) {
  const n = {};
  for (let i = 0; i < values.length; i++) {
    if (values[i] != null) n[DB_KEYS[i]] = values[i];
  }
  return n;
}

/** Add `grams` of a per-100 g map into `total`. */
export function addInto(total, per100, grams) {
  const f = grams / 100;
  for (const k in per100) {
    const v = per100[k];
    if (typeof v === 'number' && Number.isFinite(v)) total[k] = (total[k] || 0) + v * f;
  }
  return total;
}

export function scaled(per100, grams) {
  return withDerived(addInto({}, per100, grams));
}

export function withDerived(t) {
  if (t.carb != null) t.netcarb = Math.max(0, t.carb - (t.fiber || 0));
  return t;
}

/** Totals for a list of diary entries. */
export function totalsFor(entries) {
  const t = {};
  for (const e of entries) if (e.type === 'food' && e.n) addInto(t, e.n, e.grams);
  return withDerived(t);
}

export function exerciseKcal(entries) {
  return entries.reduce((s, e) => s + (e.type === 'exercise' ? e.kcal || 0 : 0), 0);
}

/** Energy split between macros, as fractions of calories from protein, carbs and fat. */
export function macroSplit(t) {
  const p = (t.prot || 0) * 4;
  const c = (t.carb || 0) * 4;
  const f = (t.fat || 0) * 9;
  const sum = p + c + f;
  if (!sum) return { p: 0, c: 0, f: 0 };
  return { p: p / sum, c: c / sum, f: f / sum };
}

/** Status of an amount against a {min,max} target. */
export function status(value, target) {
  if (!target) return { pct: null, state: 'none' };
  const v = value || 0;
  if (target.max != null && v > target.max) return { pct: target.min ? v / target.min : 1, state: 'over' };
  if (target.min) {
    const pct = v / target.min;
    return { pct, state: pct >= 1 ? 'met' : 'under' };
  }
  if (target.max != null) return { pct: v / target.max, state: 'limit' };
  return { pct: null, state: 'none' };
}
