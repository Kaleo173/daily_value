// Profile, energy plan and nutrient targets (DRI-based defaults the user can override).
import { parseISODate } from './util.js';

export const DEFAULT_PROFILE = {
  sex: 'female',
  birthdate: '1985-06-15',
  heightCm: 168,
  weightKg: 70,
  activity: 1.375,
  goal: 'maintain', // lose | maintain | gain
  rateKg: 0.5, // per week
  macroPreset: 'balanced',
  macroPct: { p: 25, c: 45, f: 30 },
  netCarbs: false,
  energyOverride: null,
  addExercise: true,
  units: { weight: 'kg', height: 'cm', glucose: 'mgdl' },
  theme: 'auto',
  meals: ['Breakfast', 'Lunch', 'Dinner', 'Snacks'],
  fastGoalHours: 16,
  notifyFast: false,
  setupDone: false,
};

export const ACTIVITY_LEVELS = [
  { v: 1.2, label: 'Sedentary', hint: 'Mostly sitting, little exercise' },
  { v: 1.375, label: 'Lightly active', hint: 'Light exercise 1–3 days a week' },
  { v: 1.55, label: 'Moderately active', hint: 'Exercise 3–5 days a week' },
  { v: 1.725, label: 'Very active', hint: 'Hard exercise 6–7 days a week' },
  { v: 1.9, label: 'Extremely active', hint: 'Physical job plus training' },
];

export const MACRO_PRESETS = {
  balanced: { label: 'Balanced', p: 25, c: 45, f: 30 },
  highProtein: { label: 'High protein', p: 35, c: 35, f: 30 },
  lowCarb: { label: 'Low carb', p: 30, c: 20, f: 50 },
  keto: { label: 'Keto', p: 20, c: 5, f: 75 },
  custom: { label: 'Custom' },
};

export function macroPct(profile) {
  const preset = MACRO_PRESETS[profile.macroPreset];
  if (preset && profile.macroPreset !== 'custom') return { p: preset.p, c: preset.c, f: preset.f };
  return profile.macroPct;
}

export function ageOf(profile, on = new Date()) {
  const b = parseISODate(profile.birthdate || DEFAULT_PROFILE.birthdate);
  let age = on.getFullYear() - b.getFullYear();
  const m = on.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && on.getDate() < b.getDate())) age--;
  return Math.max(1, age);
}

/** Mifflin–St Jeor resting energy. */
export function bmr(profile, weightKg) {
  const base = 10 * weightKg + 6.25 * profile.heightCm - 5 * ageOf(profile);
  return Math.round(profile.sex === 'male' ? base + 5 : base - 161);
}

const KCAL_PER_KG = 7700;

export function energyPlan(profile, weightKg) {
  const rest = bmr(profile, weightKg);
  const tdee = Math.round(rest * profile.activity);
  let adjust = 0;
  if (profile.goal === 'lose') adjust = -Math.round((profile.rateKg * KCAL_PER_KG) / 7);
  if (profile.goal === 'gain') adjust = Math.round((profile.rateKg * KCAL_PER_KG) / 7);
  const floor = profile.sex === 'male' ? 1500 : 1200;
  let target = Math.max(floor, tdee + adjust);
  if (profile.energyOverride) target = profile.energyOverride;
  return { bmr: rest, tdee, adjust, target, floorApplied: !profile.energyOverride && tdee + adjust < floor };
}

// ---- Dietary Reference Intakes (adults; US/Canada NASEM) -----------------------
// Each entry returns [min, max] for (sex, age). Values for under-19s fall back to adult values.
const M = (male, female) => (sex) => (sex === 'male' ? male : female);

function dri(sex, age) {
  const male = sex === 'male';
  const older = age > 50;
  const oldest = age > 70;
  return {
    vitA: [M(900, 700)(sex), 3000],
    vitC: [M(90, 75)(sex), 2000],
    vitD: [oldest ? 20 : 15, 100],
    vitE: [15, 1000],
    vitK: [M(120, 90)(sex), null],
    b1: [M(1.2, 1.1)(sex), null],
    b2: [M(1.3, 1.1)(sex), null],
    b3: [M(16, 14)(sex), 35],
    b5: [5, null],
    b6: [older ? M(1.7, 1.5)(sex) : 1.3, 100],
    folate: [400, null],
    b12: [2.4, null],
    choline: [M(550, 425)(sex), 3500],
    ca: [(!male && older) || oldest ? 1200 : 1000, older ? 2000 : 2500],
    cu: [0.9, 10],
    fe: [male || older ? 8 : 18, 45],
    mg: [male ? (age <= 30 ? 400 : 420) : age <= 30 ? 310 : 320, null],
    mn: [M(2.3, 1.8)(sex), 11],
    p: [700, oldest ? 3000 : 4000],
    k: [M(3400, 2600)(sex), null],
    se: [55, 400],
    na: [1500, 2300],
    zn: [M(11, 8)(sex), 40],
    fiber: [male ? (older ? 30 : 38) : older ? 21 : 25, null],
    water: [M(3700, 2700)(sex), null],
    o3: [M(1.6, 1.1)(sex), null],
    o6: [male ? (older ? 14 : 17) : older ? 11 : 12, null],
    caf: [null, 400],
  };
}

// Essential amino acids, mg per kg body weight per day (WHO/FAO/UNU 2007).
const AMINO_MG_PER_KG = { his: 10, ile: 20, leu: 39, lys: 30, met: 10.4, cys: 4.1, phe: 15, tyr: 10, thr: 15, trp: 4, val: 26 };

/**
 * Targets as { key: { min, max } }. `overrides` holds user edits per nutrient
 * ({ min, max } where null clears that side and undefined keeps the default).
 */
export function computeTargets(profile, weightKg, overrides = {}, energyTarget) {
  const age = ageOf(profile);
  const t = {};
  for (const [k, [min, max]] of Object.entries(dri(profile.sex, age))) t[k] = { min, max };

  const kcal = energyTarget ?? energyPlan(profile, weightKg).target;
  const pct = macroPct(profile);
  t.kcal = { min: kcal, max: null };
  t.prot = { min: Math.round((kcal * pct.p) / 100 / 4), max: null };
  const carbG = Math.round((kcal * pct.c) / 100 / 4);
  if (profile.netCarbs) {
    t.netcarb = { min: carbG, max: null };
  } else {
    t.carb = { min: carbG, max: null };
  }
  t.fat = { min: Math.round((kcal * pct.f) / 100 / 9), max: null };
  t.sat = { min: null, max: Math.round((kcal * 0.1) / 9) };
  t.trans = { min: null, max: null };
  for (const [k, mgPerKg] of Object.entries(AMINO_MG_PER_KG)) {
    t[k] = { min: Math.round(((mgPerKg * weightKg) / 1000) * 100) / 100, max: null };
  }

  for (const [k, o] of Object.entries(overrides || {})) {
    const cur = t[k] || { min: null, max: null };
    t[k] = {
      min: o.min === undefined ? cur.min : o.min,
      max: o.max === undefined ? cur.max : o.max,
      custom: true,
    };
  }
  return t;
}

// ---- Biometrics --------------------------------------------------------------
export const KG_PER_LB = 0.45359237;
export const CM_PER_IN = 2.54;
export const MGDL_PER_MMOL = 18.016;

/**
 * Each biometric type is stored in a canonical unit; `display` converts for the
 * user's unit preferences and `parse` converts back.
 */
export const BIO_TYPES = {
  weight: {
    name: 'Weight',
    unit: (u) => (u.weight === 'lb' ? 'lb' : 'kg'),
    display: (v, u) => (u.weight === 'lb' ? v / KG_PER_LB : v),
    parse: (v, u) => (u.weight === 'lb' ? v * KG_PER_LB : v),
    dp: 1,
  },
  bodyfat: { name: 'Body fat', unit: () => '%', dp: 1 },
  waist: {
    name: 'Waist',
    unit: (u) => (u.height === 'in' ? 'in' : 'cm'),
    display: (v, u) => (u.height === 'in' ? v / CM_PER_IN : v),
    parse: (v, u) => (u.height === 'in' ? v * CM_PER_IN : v),
    dp: 1,
  },
  bp: { name: 'Blood pressure', unit: () => 'mmHg', dp: 0, pair: ['Systolic', 'Diastolic'] },
  hr: { name: 'Resting heart rate', unit: () => 'bpm', dp: 0 },
  glucose: {
    name: 'Blood glucose',
    unit: (u) => (u.glucose === 'mmol' ? 'mmol/L' : 'mg/dL'),
    display: (v, u) => (u.glucose === 'mmol' ? v / MGDL_PER_MMOL : v),
    parse: (v, u) => (u.glucose === 'mmol' ? v * MGDL_PER_MMOL : v),
    dp: (u) => (u.glucose === 'mmol' ? 1 : 0),
  },
  ketones: { name: 'Blood ketones', unit: () => 'mmol/L', dp: 1 },
  sleep: { name: 'Sleep', unit: () => 'h', dp: 1 },
};

export function bioDisplay(type, value, units) {
  const t = BIO_TYPES[type];
  if (!t || value == null) return value;
  return t.display ? t.display(value, units) : value;
}
export function bioParse(type, value, units) {
  const t = BIO_TYPES[type];
  if (!t || value == null) return value;
  return t.parse ? t.parse(value, units) : value;
}
export function bioDp(type, units) {
  const dp = BIO_TYPES[type]?.dp ?? 1;
  return typeof dp === 'function' ? dp(units) : dp;
}
