// More: profile and targets, settings, backups, about. Also the first-run setup screen.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import * as db from '../db.js';
import { NUTRIENTS, GROUPS, BY_KEY } from '../nutrients.js';
import {
  ACTIVITY_LEVELS, MACRO_PRESETS, energyPlan, computeTargets, macroPct, ageOf,
  KG_PER_LB, CM_PER_IN, DEFAULT_PROFILE,
} from '../profile.js';
import { useCtx, saveProfile } from '../store.js';
import { Icon, toast, confirmDialog, NumInput, Field, Segmented, Toggle } from '../ui.js';
import { fmt, parseNum, todayISO, downloadFile, pickFile, formatDateTime, uid, nowTimeHM } from '../util.js';
import { amountText } from './diary.js';

// ---- menu ----------------------------------------------------------------------------
export function MoreView() {
  const ctx = useCtx();
  const items = [
    { href: '#/more/profile', icon: 'user', label: 'Profile and energy', hint: `${fmt(ctx.plan.target)} kcal a day` },
    { href: '#/more/targets', icon: 'target', label: 'Nutrient targets', hint: 'Vitamins, minerals, limits' },
    { href: '#/more/biometrics', icon: 'pulse', label: 'Biometrics', hint: 'Weight, blood pressure, glucose…' },
    { href: '#/more/foods', icon: 'book', label: 'My foods and recipes' },
    { href: '#/more/settings', icon: 'sliders', label: 'Settings and backup', hint: backupHint(ctx) },
    { href: '#/more/about', icon: 'info', label: 'About and data sources' },
  ];
  return html`<div class="screen">
    <header class="screen-head"><h1>More</h1></header>
    <nav class="menu">
      ${items.map(
        (i) => html`<a class="menu-item" href=${i.href}>
          <${Icon} name=${i.icon} />
          <span class="menu-text"><span>${i.label}</span>${i.hint ? html`<span class="muted small">${i.hint}</span>` : null}</span>
          <${Icon} name="right" size=${18} />
        </a>`
      )}
    </nav>
  </div>`;
}

function backupHint(ctx) {
  const last = ctx.profile.lastBackupAt;
  if (!last) return 'No backup yet';
  const days = Math.floor((Date.now() - last) / 86400000);
  return days === 0 ? 'Backed up today' : `Last backup ${days} ${days === 1 ? 'day' : 'days'} ago`;
}

function BackHead({ title }) {
  return html`<header class="screen-head"><a class="icon-btn" href="#/more" aria-label="Back"><${Icon} name="left" /></a><h1>${title}</h1></header>`;
}

// ---- profile -------------------------------------------------------------------------
function ProfileForm({ onboarding = false }) {
  const ctx = useCtx();
  const p = ctx.profile;
  const imperial = p.units.weight === 'lb';
  const inches = p.units.height === 'in';
  const [d, setD] = useState(() => ({
    sex: p.sex,
    birthdate: p.birthdate,
    heightCm: p.heightCm,
    ft: String(Math.floor(p.heightCm / CM_PER_IN / 12)),
    inch: String(Math.round((p.heightCm / CM_PER_IN) % 12)),
    cm: String(Math.round(p.heightCm)),
    weight: String(Math.round((imperial ? ctx.weightKg / KG_PER_LB : ctx.weightKg) * 10) / 10),
    activity: p.activity,
    goal: p.goal,
    rate: String(imperial ? Math.round((p.rateKg / KG_PER_LB) * 100) / 100 : p.rateKg),
    macroPreset: p.macroPreset,
    mp: String(p.macroPct.p),
    mc: String(p.macroPct.c),
    mf: String(p.macroPct.f),
    netCarbs: p.netCarbs,
    addExercise: p.addExercise,
    override: p.energyOverride ? String(p.energyOverride) : '',
  }));
  const [error, setError] = useState(null);
  const set = (k) => (v) => setD({ ...d, [k]: v });

  const heightCm = inches ? ((parseNum(d.ft) || 0) * 12 + (parseNum(d.inch) || 0)) * CM_PER_IN : parseNum(d.cm) || 0;
  const weightKg = (parseNum(d.weight) || 0) * (imperial ? KG_PER_LB : 1);
  const rateKg = (parseNum(d.rate) || 0) * (imperial ? KG_PER_LB : 1);
  const custom = d.macroPreset === 'custom';
  const pct = { p: parseNum(d.mp) || 0, c: parseNum(d.mc) || 0, f: parseNum(d.mf) || 0 };
  const pctSum = pct.p + pct.c + pct.f;
  const draft = {
    ...p,
    sex: d.sex,
    birthdate: d.birthdate,
    heightCm,
    weightKg,
    activity: d.activity,
    goal: d.goal,
    rateKg,
    macroPreset: d.macroPreset,
    macroPct: custom ? pct : p.macroPct,
    netCarbs: d.netCarbs,
    addExercise: d.addExercise,
    energyOverride: parseNum(d.override) || null,
  };
  const valid = heightCm > 80 && heightCm < 260 && weightKg > 25 && weightKg < 400 && d.birthdate && (!custom || Math.abs(pctSum - 100) < 0.5);
  const plan = valid ? energyPlan(draft, weightKg) : null;
  const macros = macroPct(draft);

  const save = async () => {
    if (!valid) {
      setError(custom && Math.abs(pctSum - 100) >= 0.5 ? `Macro percentages add up to ${fmt(pctSum)}%. Make them total 100%.` : 'Check height, weight and birth date.');
      return;
    }
    const { weightKg: _w, ...rest } = draft;
    await saveProfile({ ...rest, weightKg, setupDone: true });
    // Log the entered weight as a reading when it differs from the latest one.
    if (Math.abs(weightKg - ctx.weightKg) > 0.05 || !ctx.weightFromLog) {
      await db.put('bio', { id: uid(), date: todayISO(), time: nowTimeHM(), type: 'weight', value: weightKg, createdAt: Date.now() });
    }
    toast('Profile saved');
    if (onboarding) location.hash = '#/diary';
  };

  return html`<div class="pad stack profile-form">
    <${Field} label="Sex" hint="Used for energy and nutrient recommendations.">
      <${Segmented} label="Sex" value=${d.sex} onChange=${set('sex')} options=${[{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }]} />
    </${Field}>
    <div class="two-col">
      <${Field} label="Birth date"><input type="date" value=${d.birthdate} max=${todayISO()} onInput=${(e) => set('birthdate')(e.currentTarget.value)} /></${Field}>
      ${inches
        ? html`<${Field} label="Height"><span class="inline-inputs">
            <${NumInput} value=${d.ft} onValue=${set('ft')} unit="ft" label="Height, feet" />
            <${NumInput} value=${d.inch} onValue=${set('inch')} unit="in" label="Height, inches" /></span></${Field}>`
        : html`<${Field} label="Height"><${NumInput} value=${d.cm} onValue=${set('cm')} unit="cm" label="Height in centimeters" /></${Field}>`}
    </div>
    <${Field} label="Current weight" hint=${ctx.weightFromLog ? 'Saving a new value also logs it as a weigh-in.' : null}>
      <${NumInput} value=${d.weight} onValue=${set('weight')} unit=${imperial ? 'lb' : 'kg'} label="Current weight" />
    </${Field}>
    <${Field} label="Activity outside exercise">
      <select value=${d.activity} onChange=${(e) => set('activity')(Number(e.currentTarget.value))}>
        ${ACTIVITY_LEVELS.map((a) => html`<option value=${a.v}>${a.label}: ${a.hint}</option>`)}
      </select>
    </${Field}>
    <${Field} label="Goal">
      <${Segmented} label="Goal" value=${d.goal} onChange=${set('goal')} options=${[{ value: 'lose', label: 'Lose' }, { value: 'maintain', label: 'Maintain' }, { value: 'gain', label: 'Gain' }]} />
    </${Field}>
    ${d.goal !== 'maintain'
      ? html`<${Field} label="Rate per week"><${NumInput} value=${d.rate} onValue=${set('rate')} unit=${imperial ? 'lb' : 'kg'} label="Rate per week" /></${Field}>`
      : null}

    ${onboarding
      ? null
      : html`
        <${Field} label="Macro split">
          <select value=${d.macroPreset} onChange=${(e) => set('macroPreset')(e.currentTarget.value)}>
            ${Object.entries(MACRO_PRESETS).map(([k, m]) => html`<option value=${k}>${m.label}${m.p != null ? `: ${m.p}% protein, ${m.c}% carbs, ${m.f}% fat` : ''}</option>`)}
          </select>
        </${Field}>
        ${custom
          ? html`<div class="three-col">
              <${Field} label="Protein"><${NumInput} value=${d.mp} onValue=${set('mp')} unit="%" label="Protein percent" /></${Field}>
              <${Field} label="Carbs"><${NumInput} value=${d.mc} onValue=${set('mc')} unit="%" label="Carbs percent" /></${Field}>
              <${Field} label="Fat"><${NumInput} value=${d.mf} onValue=${set('mf')} unit="%" label="Fat percent" /></${Field}>
            </div>
            <p class=${Math.abs(pctSum - 100) < 0.5 ? 'muted small' : 'error small'}>Total ${fmt(pctSum)}%</p>`
          : null}
        <${Toggle} label="Track net carbs" hint="Carbs minus fiber; common for low-carb and keto." checked=${d.netCarbs} onChange=${set('netCarbs')} />
        <${Toggle} label="Add exercise to my energy target" hint="Calories burned in logged exercise raise that day's target." checked=${d.addExercise} onChange=${set('addExercise')} />
        <${Field} label="Energy target override" hint="Leave empty to use the calculated target.">
          <${NumInput} value=${d.override} onValue=${set('override')} unit="kcal" label="Energy target override" placeholder="Auto" />
        </${Field}>`}

    ${plan
      ? html`<section class="label plan" aria-label="Energy plan">
          <h2 class="label-title">Your energy plan</h2>
          <div class="plan-row"><span>Resting (BMR, age ${ageOf(draft)})</span><span class="num">${fmt(plan.bmr)} kcal</span></div>
          <div class="plan-row"><span>Daily burn with activity</span><span class="num">${fmt(plan.tdee)} kcal</span></div>
          ${plan.adjust ? html`<div class="plan-row"><span>${plan.adjust < 0 ? 'Deficit' : 'Surplus'} for your goal</span><span class="num">${plan.adjust > 0 ? '+' : '−'}${fmt(Math.abs(plan.adjust))} kcal</span></div>` : null}
          <div class="plan-row is-total"><span>Daily target</span><span class="num">${fmt(plan.target)} kcal</span></div>
          <div class="plan-row"><span>Protein, carbs, fat</span><span class="num">${fmt((plan.target * macros.p) / 400)} g, ${fmt((plan.target * macros.c) / 400)} g, ${fmt((plan.target * macros.f) / 900)} g</span></div>
          ${plan.floorApplied ? html`<p class="muted small">Raised to a minimum of ${fmt(plan.target)} kcal. Very low intakes are hard to meet nutrient targets on.</p>` : null}
        </section>`
      : null}
    ${error ? html`<p class="error" role="alert">${error}</p>` : null}
    <div class="btn-row">
      ${onboarding ? html`<button class="btn ghost" onClick=${async () => { await saveProfile({ setupDone: true }); location.hash = '#/diary'; }}>Skip for now</button>` : null}
      <button class="btn primary grow" onClick=${save}>${onboarding ? 'Save and start' : 'Save profile'}</button>
    </div>
  </div>`;
}

export function ProfileView() {
  return html`<div class="screen"><${BackHead} title="Profile and energy" /><${ProfileForm} /></div>`;
}

export function WelcomeView() {
  return html`<div class="screen welcome">
    <header class="welcome-head">
      <p class="brand">Daily Value</p>
      <h1>Track what you eat, down to the micronutrient, and time your fasts.</h1>
      <p class="muted">A few details set your energy and nutrient targets. Everything stays on this phone.</p>
    </header>
    <${ProfileForm} onboarding=${true} />
  </div>`;
}

// ---- targets -------------------------------------------------------------------------
export function TargetsView() {
  const ctx = useCtx();
  const defaults = computeTargets(ctx.profile, ctx.weightKg, {}, ctx.plan.target);
  const [draft, setDraft] = useState(() => {
    const o = {};
    for (const [k, v] of Object.entries(ctx.overrides)) {
      o[k] = { min: v.min === undefined ? '' : v.min === null ? '0' : String(v.min), max: v.max === undefined ? '' : v.max === null ? '0' : String(v.max) };
    }
    return o;
  });
  const setVal = (k, side, val) => setDraft({ ...draft, [k]: { ...(draft[k] || { min: '', max: '' }), [side]: val } });

  const save = async () => {
    const out = {};
    for (const [k, v] of Object.entries(draft)) {
      const o = {};
      for (const side of ['min', 'max']) {
        const s = (v[side] ?? '').trim();
        if (s === '') continue;
        const n = parseNum(s);
        if (n == null) continue;
        o[side] = n === 0 ? null : n;
      }
      if (Object.keys(o).length) out[k] = o;
    }
    await db.kv.set('targetOverrides', out);
    toast('Targets saved');
  };
  const reset = async () => {
    if (!(await confirmDialog('Reset all targets?', 'Every nutrient goes back to the recommended amount for your profile.', { confirmLabel: 'Reset' }))) return;
    setDraft({});
    await db.kv.set('targetOverrides', {});
    toast('Targets reset');
  };

  const fmtD = (v, dp) => (v == null ? 'none' : fmt(v, dp));
  return html`<div class="screen">
    <${BackHead} title="Nutrient targets" />
    <p class="pad muted small">Defaults follow the US/Canada Dietary Reference Intakes for your age and sex. Leave a box empty to use the default; enter 0 to remove that target. Energy comes from your profile.</p>
    ${GROUPS.map(
      (g) => html`<section class="label targets-group">
        <h2 class="label-title">${g}</h2>
        <div class="target-row target-head muted small"><span></span><span>Minimum</span><span>Maximum</span></div>
        ${NUTRIENTS.filter((n) => n.group === g && n.k !== 'kcal').map((n) => {
          const def = defaults[n.k] || {};
          const v = draft[n.k] || { min: '', max: '' };
          return html`<div class="target-row">
            <span class=${n.sub ? 'is-sub' : ''}>${n.name} <span class="muted small">${n.unit}</span></span>
            <${NumInput} value=${v.min} onValue=${(val) => setVal(n.k, 'min', val)} placeholder=${fmtD(def.min, n.dp)} label=${`${n.name} minimum`} />
            <${NumInput} value=${v.max} onValue=${(val) => setVal(n.k, 'max', val)} placeholder=${fmtD(def.max, n.dp)} label=${`${n.name} maximum`} />
          </div>`;
        })}
      </section>`
    )}
    <div class="pad btn-row sticky-actions">
      <button class="btn ghost" onClick=${reset}>Reset all</button>
      <button class="btn primary grow" onClick=${save}>Save targets</button>
    </div>
  </div>`;
}

// ---- settings and data ---------------------------------------------------------------
function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function SettingsView() {
  const ctx = useCtx();
  const p = ctx.profile;
  const [meals, setMeals] = useState(p.meals);
  const [persisted, setPersisted] = useState(null);
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted);
  }, []);

  const setUnits = (k) => (v) => saveProfile({ units: { ...p.units, [k]: v } });

  const exportJson = async () => {
    const data = await db.exportAll();
    downloadFile(`daily-value-backup-${todayISO()}.json`, JSON.stringify(data));
    await saveProfile({ lastBackupAt: Date.now() });
    toast('Backup downloaded');
  };
  const importJson = async () => {
    const file = await pickFile('application/json,.json');
    if (!file) return;
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      return toast("That file isn't valid JSON.");
    }
    const n = Array.isArray(data.entries) ? data.entries.length : 0;
    if (!(await confirmDialog('Replace all data with this backup?', `The backup has ${n} diary entries${data.exportedAt ? ` and was made ${formatDateTime(Date.parse(data.exportedAt))}` : ''}. Everything currently on this phone will be replaced.`, { confirmLabel: 'Restore backup', danger: true }))) return;
    try {
      await db.importAll(data);
      toast('Backup restored');
    } catch (e) {
      toast(e.message);
    }
  };
  const exportCsv = async () => {
    const rows = (await db.getAll('entries')).filter((e) => e.type === 'food').sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt));
    const keys = NUTRIENTS.filter((n) => !n.derived).map((n) => n.k);
    const head = ['date', 'meal', 'food', 'amount', 'grams', ...keys.map((k) => `${BY_KEY[k].name} (${BY_KEY[k].unit})`)];
    const lines = [head.map(csvCell).join(',')];
    for (const e of rows) {
      const f = e.grams / 100;
      lines.push([e.date, p.meals[e.meal] ?? '', e.food.name, amountText(e), Math.round(e.grams * 10) / 10, ...keys.map((k) => (e.n[k] == null ? '' : Math.round(e.n[k] * f * 1000) / 1000))].map(csvCell).join(','));
    }
    downloadFile(`daily-value-diary-${todayISO()}.csv`, lines.join('\n'), 'text/csv');
    toast('Diary CSV downloaded');
  };
  const persist = async () => {
    const ok = await navigator.storage?.persist?.();
    setPersisted(!!ok);
    toast(ok ? 'Storage is now protected' : 'The browser declined. Installing the app to your home screen usually allows it.');
  };
  const wipe = async () => {
    if (!(await confirmDialog('Delete all data?', 'Your diary, fasts, biometrics, foods and settings will be erased from this phone. Download a backup first if you might want them back.', { confirmLabel: 'Delete everything', danger: true }))) return;
    await db.clearAll();
    toast('All data deleted');
    location.hash = '#/welcome';
  };

  return html`<div class="screen">
    <${BackHead} title="Settings and backup" />
    <section class="card pad stack">
      <h2 class="section-title">Units</h2>
      <${Field} label="Body weight"><${Segmented} label="Body weight" value=${p.units.weight} onChange=${setUnits('weight')} options=${[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} /></${Field}>
      <${Field} label="Height and waist"><${Segmented} label="Height and waist" value=${p.units.height} onChange=${setUnits('height')} options=${[{ value: 'cm', label: 'cm' }, { value: 'in', label: 'ft / in' }]} /></${Field}>
      <${Field} label="Blood glucose"><${Segmented} label="Blood glucose" value=${p.units.glucose} onChange=${setUnits('glucose')} options=${[{ value: 'mgdl', label: 'mg/dL' }, { value: 'mmol', label: 'mmol/L' }]} /></${Field}>
    </section>

    <section class="card pad stack">
      <h2 class="section-title">Appearance</h2>
      <${Segmented} label="Theme" value=${p.theme} onChange=${(v) => saveProfile({ theme: v })} options=${[{ value: 'auto', label: 'Match phone' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
    </section>

    <section class="card pad stack">
      <h2 class="section-title">Meal names</h2>
      ${meals.map(
        (m, i) => html`<input type="text" value=${m} aria-label=${`Meal ${i + 1} name`}
          onInput=${(e) => { const next = [...meals]; next[i] = e.currentTarget.value; setMeals(next); }}
          onBlur=${() => saveProfile({ meals: meals.map((x, j) => x.trim() || DEFAULT_PROFILE.meals[j]) })} />`
      )}
    </section>

    <section class="card pad stack">
      <h2 class="section-title">Your data</h2>
      <p class="muted small">Everything is stored only on this phone, in this browser. Download a backup now and then, and before switching phones or clearing browser data. ${backupHint(ctx)}.</p>
      <button class="btn ghost wide" onClick=${exportJson}><${Icon} name="download" size=${18} />Download backup</button>
      <button class="btn ghost wide" onClick=${importJson}><${Icon} name="upload" size=${18} />Restore from backup</button>
      <button class="btn ghost wide" onClick=${exportCsv}><${Icon} name="download" size=${18} />Export diary as CSV</button>
      ${persisted === false
        ? html`<button class="btn ghost wide" onClick=${persist}><${Icon} name="check" size=${18} />Protect my data from cleanup</button>`
        : persisted
          ? html`<p class="muted small"><${Icon} name="check" size=${14} /> Storage is protected from automatic cleanup.</p>`
          : null}
      <button class="btn ghost wide danger-text" onClick=${wipe}><${Icon} name="trash" size=${18} />Delete all data</button>
    </section>
  </div>`;
}

export function AboutView() {
  return html`<div class="screen">
    <${BackHead} title="About" />
    <div class="pad prose">
      <p><strong>Daily Value</strong> tracks food, nutrients, fasting and biometrics. It works offline and keeps your data on this device.</p>
      <h2 class="section-title">Food data</h2>
      <p>The built-in database combines USDA FoodData Central's SR Legacy and FNDDS (Survey) datasets: about 13,000 foods with full vitamin and mineral profiles. USDA data is in the public domain.</p>
      <p>Packaged foods and barcodes come from Open Food Facts, a free, collaborative database (Open Database License). Its entries are added by volunteers and are often less complete.</p>
      <h2 class="section-title">Targets</h2>
      <p>Energy uses the Mifflin–St Jeor equation. Vitamin and mineral targets follow the US/Canada Dietary Reference Intakes for adults. Amino acid targets use WHO/FAO/UNU requirements per kilogram of body weight.</p>
      <h2 class="section-title">Not medical advice</h2>
      <p>Numbers here are estimates. Talk to a doctor or dietitian before extended fasting or large diet changes, especially if you have a medical condition, take medication, or are pregnant.</p>
      <p class="muted small">Typeface: Archivo by Omnibus-Type (SIL Open Font License).</p>
    </div>
  </div>`;
}
