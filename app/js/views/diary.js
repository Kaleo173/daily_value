// The daily diary: energy and macro summary, meals, exercise, biometrics, notes, nutrient label.
import { html, useState, useRef } from '../vendor/preact-htm.js';
import * as db from '../db.js';
import { totalsFor, exerciseKcal, macroSplit, status } from '../nutrients.js';
import { useCtx, useAsync, useVersion, useTick } from '../store.js';
import { openSheet, closeSheet, SheetHeader, Icon, Bar, toast, chooseAction, confirmDialog, NumInput, Field } from '../ui.js';
import { fmt, fmtAmount, parseNum, uid, addDays, todayISO, formatDay, formatDuration, mealForNow, parseISODate } from '../util.js';
import { MacroRows, NutrientPanel, knownKeys } from './common.js';
import { SplitBar } from '../charts.js';
import { openAddFood, openEditEntry } from './addfood.js';
import { BIO_TYPES } from '../profile.js';
import { openBioSheet, bioText } from './biometrics.js';
import { WATER } from '../foods.js';

async function loadDay(date) {
  const [entries, bio, fast] = await Promise.all([db.entriesOn(date), db.bioOn(date), db.activeFast()]);
  entries.sort((a, b) => a.createdAt - b.createdAt);
  bio.sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  return { entries, bio, fast };
}

export function amountText(e) {
  const q = fmtAmount(e.qty);
  const l = e.portion.label;
  const g = `${fmtAmount(e.grams)} g`;
  if (l === 'g' || l === '100 g') return g;
  if (l === 'oz') return `${q} oz (${g})`;
  if (/^1 /.test(l)) return `${q} ${l.slice(2)} (${g})`;
  return `${q} × ${l} (${g})`;
}

// ---- small editors -------------------------------------------------------------------
const ACTIVITIES = [
  { name: 'Walking, moderate pace', met: 3.5 },
  { name: 'Walking, brisk', met: 4.3 },
  { name: 'Running, 8 km/h (5 mph)', met: 8.3 },
  { name: 'Running, 10 km/h (6 mph)', met: 9.8 },
  { name: 'Cycling, moderate', met: 6.8 },
  { name: 'Swimming, moderate', met: 5.8 },
  { name: 'Weight training', met: 5.0 },
  { name: 'HIIT or circuit training', met: 8.0 },
  { name: 'Rowing machine, moderate', met: 7.0 },
  { name: 'Elliptical trainer', met: 5.0 },
  { name: 'Hiking', met: 6.0 },
  { name: 'Yoga', met: 2.5 },
  { name: 'Other (enter calories)', met: null },
];

function openExercise({ date, entry }) {
  return openSheet(() => html`<${ExerciseEditor} date=${date} entry=${entry} />`, { title: 'Exercise' });
}

function ExerciseEditor({ date, entry }) {
  const ctx = useCtx();
  const initial = entry ? Math.max(0, ACTIVITIES.findIndex((a) => a.name === entry.name)) : 0;
  const [idx, setIdx] = useState(entry && ACTIVITIES[initial].name !== entry.name ? ACTIVITIES.length - 1 : initial);
  const [minutes, setMinutes] = useState(entry ? String(entry.minutes || '') : '30');
  const [kcalStr, setKcal] = useState(entry ? String(Math.round(entry.kcal)) : '');
  const [customName, setCustomName] = useState(entry && ACTIVITIES[idx].met == null ? entry.name : '');
  const act = ACTIVITIES[idx];
  const mins = parseNum(minutes) || 0;
  // Net calories: MET minus the 1 MET of resting energy already counted in your baseline.
  const auto = act.met ? Math.round((act.met - 1) * ctx.weightKg * (mins / 60)) : null;
  const kcal = act.met ? auto : parseNum(kcalStr);

  const save = async () => {
    if (!kcal || kcal <= 0) return;
    const row = {
      id: entry?.id || uid(),
      date,
      type: 'exercise',
      name: act.met ? act.name : customName.trim() || 'Exercise',
      minutes: mins,
      kcal,
      createdAt: entry?.createdAt || Date.now(),
    };
    await db.put('entries', row);
    closeSheet(row);
    toast(entry ? 'Exercise updated' : 'Exercise added');
  };
  const remove = async () => {
    await db.del('entries', entry.id);
    closeSheet(null);
    toast('Exercise deleted', { action: { label: 'Undo', fn: () => db.put('entries', entry) } });
  };

  return html`<div class="form-sheet">
    <${SheetHeader} title=${entry ? 'Edit exercise' : 'Add exercise'} />
    <div class="pad stack">
      <${Field} label="Activity">
        <select value=${idx} onChange=${(e) => setIdx(Number(e.currentTarget.value))}>
          ${ACTIVITIES.map((a, i) => html`<option value=${i}>${a.name}</option>`)}
        </select>
      </${Field}>
      ${act.met == null ? html`<${Field} label="Name"><input type="text" value=${customName} onInput=${(e) => setCustomName(e.currentTarget.value)} placeholder="e.g. Tennis" /></${Field}>` : null}
      <div class="two-col">
        <${Field} label="Duration"><${NumInput} value=${minutes} onValue=${setMinutes} unit="min" label="Duration in minutes" /></${Field}>
        ${act.met
          ? html`<${Field} label="Burned"><output class="readout">${fmt(auto)} kcal</output></${Field}>`
          : html`<${Field} label="Burned"><${NumInput} value=${kcalStr} onValue=${setKcal} unit="kcal" label="Calories burned" autofocus /></${Field}>`}
      </div>
      ${act.met ? html`<p class="muted small">Estimated from your weight (${fmt(ctx.weightKg, 1)} kg), not counting resting energy.</p>` : null}
    </div>
    <footer class="sheet-foot">
      ${entry ? html`<button class="btn ghost danger-text" onClick=${remove}><${Icon} name="trash" size=${18} />Delete</button>` : null}
      <button class="btn primary grow" disabled=${!kcal || kcal <= 0} onClick=${save}>${entry ? 'Save exercise' : 'Add exercise'}</button>
    </footer>
  </div>`;
}

function openNote({ date, entry }) {
  return openSheet(() => html`<${NoteEditor} date=${date} entry=${entry} />`, { title: 'Note' });
}

function NoteEditor({ date, entry }) {
  const [text, setText] = useState(entry?.text || '');
  const save = async () => {
    if (!text.trim()) return;
    await db.put('entries', { id: entry?.id || uid(), date, type: 'note', text: text.trim(), createdAt: entry?.createdAt || Date.now() });
    closeSheet(true);
  };
  const remove = async () => {
    await db.del('entries', entry.id);
    closeSheet(null);
    toast('Note deleted', { action: { label: 'Undo', fn: () => db.put('entries', entry) } });
  };
  return html`<div class="form-sheet">
    <${SheetHeader} title=${entry ? 'Edit note' : 'Add note'} />
    <div class="pad">
      <textarea rows="5" value=${text} onInput=${(e) => setText(e.currentTarget.value)} data-autofocus
        placeholder="How you felt, what you noticed, anything worth remembering" aria-label="Note"></textarea>
    </div>
    <footer class="sheet-foot">
      ${entry ? html`<button class="btn ghost danger-text" onClick=${remove}><${Icon} name="trash" size=${18} />Delete</button>` : null}
      <button class="btn primary grow" disabled=${!text.trim()} onClick=${save}>Save note</button>
    </footer>
  </div>`;
}

function pickDate(title, initial) {
  return openSheet(
    () => html`<${DatePickDialog} title=${title} initial=${initial} />`,
    { dialog: true, title }
  );
}
function DatePickDialog({ title, initial }) {
  const [d, setD] = useState(initial);
  return html`<div class="dialog">
    <h2>${title}</h2>
    <input type="date" value=${d} onInput=${(e) => setD(e.currentTarget.value)} data-autofocus aria-label="Date" />
    <div class="dialog-actions">
      <button class="btn ghost" onClick=${() => closeSheet(null)}>Cancel</button>
      <button class="btn primary" disabled=${!d} onClick=${() => closeSheet(d)}>Copy</button>
    </div>
  </div>`;
}

// ---- view ----------------------------------------------------------------------------
export function DiaryView({ date }) {
  const ctx = useCtx();
  const v = useVersion();
  const { data } = useAsync(() => loadDay(date), [date, v]);
  const dateInput = useRef();
  const entries = data?.entries || [];
  const foods = entries.filter((e) => e.type === 'food');
  const totals = totalsFor(entries);
  const burned = exerciseKcal(entries);
  const { profile, targets, plan } = ctx;
  const energyTarget = plan.target + (profile.addExercise ? burned : 0);
  const dayTargets = { ...targets, kcal: { min: energyTarget, max: null } };
  const eaten = totals.kcal || 0;
  const left = energyTarget - eaten;
  const split = macroSplit(totals);
  const isToday = date === todayISO();
  useTick(30000, !!data?.fast);

  const go = (d) => (location.hash = `#/diary/${d}`);
  const openPicker = () => {
    const el = dateInput.current;
    if (el?.showPicker) el.showPicker();
    else el?.click();
  };

  const addFood = (meal) => openAddFood({ date, meal: meal ?? (isToday ? mealForNow() : 0) });

  const addMenu = async () => {
    const choice = await chooseAction(null, [
      { label: 'Food', value: 'food', icon: 'apple' },
      { label: 'Water, 1 glass', value: 'water', icon: 'drop' },
      { label: 'Exercise', value: 'exercise', icon: 'flame' },
      { label: 'Biometric', value: 'bio', icon: 'pulse' },
      { label: 'Note', value: 'note', icon: 'note' },
    ]);
    if (choice === 'food') addFood();
    if (choice === 'water') {
      const row = {
        id: uid(), date, type: 'food', meal: isToday ? mealForNow() : 3, createdAt: Date.now(),
        food: { key: WATER.key, name: WATER.name, brand: '', type: 'builtin' },
        qty: 1, portion: WATER.portions[0], grams: 250, n: WATER.n,
      };
      await db.put('entries', row);
      toast('Added a glass of water', { action: { label: 'Undo', fn: () => db.del('entries', row.id) } });
    }
    if (choice === 'exercise') openExercise({ date });
    if (choice === 'bio') openBioSheet({ date });
    if (choice === 'note') openNote({ date });
  };

  const mealMenu = async (mi, rows) => {
    const opts = [];
    if (!isToday) opts.push({ label: 'Copy to today', value: 'today', icon: 'copy' });
    opts.push({ label: 'Copy to another day', value: 'other', icon: 'calendar' });
    opts.push({ label: `Delete all ${rows.length} items`, value: 'clear', icon: 'trash', danger: true });
    const choice = await chooseAction(profile.meals[mi], opts);
    if (!choice) return;
    if (choice === 'clear') {
      if (!(await confirmDialog(`Delete everything in ${profile.meals[mi]}?`, null, { confirmLabel: 'Delete', danger: true }))) return;
      await db.delMany('entries', rows.map((r) => r.id));
      toast('Meal cleared', { action: { label: 'Undo', fn: () => db.putMany('entries', rows) } });
      return;
    }
    const target = choice === 'today' ? todayISO() : await pickDate('Copy to which day?', addDays(date, 1));
    if (!target) return;
    const now = Date.now();
    await db.putMany('entries', rows.map((r, i) => ({ ...r, id: uid(), date: target, createdAt: now + i })));
    toast(`Copied ${rows.length} items to ${formatDay(target).toLowerCase() === 'today' ? 'today' : formatDay(target)}`);
  };

  const exercise = entries.filter((e) => e.type === 'exercise');
  const notes = entries.filter((e) => e.type === 'note');
  const bio = data?.bio || [];
  const fast = data?.fast;

  return html`<div class="screen diary">
    <header class="date-bar">
      <button class="icon-btn" onClick=${() => go(addDays(date, -1))} aria-label="Previous day"><${Icon} name="left" /></button>
      <button class="date-title" onClick=${openPicker}>
        <span>${formatDay(date)}</span>
        <span class="muted small">${parseISODate(date).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</span>
      </button>
      <input ref=${dateInput} type="date" class="visually-hidden-input" value=${date} tabindex="-1" aria-hidden="true"
        onChange=${(e) => e.currentTarget.value && go(e.currentTarget.value)} />
      <button class="icon-btn" onClick=${() => go(addDays(date, 1))} aria-label="Next day"><${Icon} name="right" /></button>
    </header>

    ${!isToday ? html`<div class="pad-x"><button class="link-btn small" onClick=${() => go(todayISO())}>Back to today</button></div>` : null}
    ${fast && isToday
      ? html`<a class="fast-strip" href="#/fasting"><${Icon} name="fast" size=${18} /><span>Fasting for <strong>${formatDuration(Date.now() - fast.start)}</strong></span><span class="muted small">Goal ${fast.goalHours} h</span></a>`
      : null}

    <section class="summary label" aria-label="Energy and macros">
      <div class="energy-line">
        <div>
          <div class="field-label">Energy</div>
          <div class="energy-num"><span class="hero">${fmt(eaten)}</span><span class="energy-of"> / ${fmt(energyTarget)} kcal</span></div>
        </div>
        <div class="energy-left">
          <span class="hero-sub">${fmt(Math.abs(left))}</span>
          <span class="muted small">${left >= 0 ? 'left' : 'over'}</span>
        </div>
      </div>
      <${Bar} value=${eaten} target=${{ min: energyTarget }} state=${status(eaten, { min: energyTarget, max: energyTarget * 1.1 }).state === 'over' ? 'over' : null} />
      <p class="energy-detail muted small">
        ${burned ? `Target ${fmt(plan.target)} + ${fmt(burned)} from exercise` : `Target based on ${fmt(plan.tdee)} kcal daily burn${plan.adjust ? `, ${plan.adjust > 0 ? '+' : '−'}${fmt(Math.abs(plan.adjust))} for your goal` : ''}`}
      </p>
      <${MacroRows} totals=${totals} targets=${dayTargets} netCarbs=${profile.netCarbs} />
      ${eaten > 0
        ? html`<${SplitBar} label="Calories from" parts=${[
            { name: 'Protein', value: split.p, color: 'var(--protein)' },
            { name: 'Carbs', value: split.c, color: 'var(--carbs)' },
            { name: 'Fat', value: split.f, color: 'var(--fat)' },
          ]} />`
        : null}
    </section>

    ${profile.meals.map((mealName, mi) => {
      const rows = foods.filter((e) => (e.meal ?? 3) === mi);
      const kcal = rows.reduce((s, e) => s + ((e.n.kcal || 0) * e.grams) / 100, 0);
      return html`<section class="group" aria-label=${mealName}>
        <div class="group-head">
          <h2>${mealName}</h2>
          <span class="group-kcal num">${rows.length ? `${fmt(kcal)} kcal` : ''}</span>
          ${rows.length ? html`<button class="icon-btn" onClick=${() => mealMenu(mi, rows)} aria-label=${`${mealName} options`}><${Icon} name="more" /></button>` : null}
        </div>
        ${rows.map(
          (e) => html`<button key=${e.id} class="entry" onClick=${() => openEditEntry(e)}>
            <span class="entry-main"><span class="entry-name">${e.food.name}</span><span class="entry-amt muted small">${amountText(e)}</span></span>
            <span class="entry-kcal num">${fmt(((e.n.kcal || 0) * e.grams) / 100)}</span>
          </button>`
        )}
        <button class="add-row" onClick=${() => addFood(mi)}><${Icon} name="plus" size=${18} />Add food</button>
      </section>`;
    })}

    <section class="group" aria-label="Exercise">
      <div class="group-head"><h2>Exercise</h2><span class="group-kcal num">${burned ? `−${fmt(burned)} kcal` : ''}</span></div>
      ${exercise.map(
        (e) => html`<button key=${e.id} class="entry" onClick=${() => openExercise({ date, entry: e })}>
          <span class="entry-main"><span class="entry-name">${e.name}</span><span class="entry-amt muted small">${e.minutes ? `${fmt(e.minutes)} min` : ''}</span></span>
          <span class="entry-kcal num">${fmt(e.kcal)}</span>
        </button>`
      )}
      <button class="add-row" onClick=${() => openExercise({ date })}><${Icon} name="plus" size=${18} />Add exercise</button>
    </section>

    <section class="group" aria-label="Biometrics">
      <div class="group-head"><h2>Biometrics</h2></div>
      ${bio.map(
        (b) => html`<button key=${b.id} class="entry" onClick=${() => openBioSheet({ entry: b })}>
          <span class="entry-main"><span class="entry-name">${bioLabel(b.type)}</span><span class="entry-amt muted small">${b.time}</span></span>
          <span class="entry-kcal num">${bioText(b, profile.units)}</span>
        </button>`
      )}
      <button class="add-row" onClick=${() => openBioSheet({ date })}><${Icon} name="plus" size=${18} />Add biometric</button>
    </section>

    ${notes.length
      ? html`<section class="group" aria-label="Notes">
          <div class="group-head"><h2>Notes</h2></div>
          ${notes.map(
            (n) => html`<button key=${n.id} class="entry note" onClick=${() => openNote({ date, entry: n })}><span class="entry-main"><span>${n.text}</span></span></button>`
          )}
        </section>`
      : null}

    <${NutrientPanel} totals=${totals} targets=${dayTargets} known=${foods.length ? knownKeys(foods.map((f) => f.n)) : null}
      title="Nutrients" note=${foods.length ? null : 'Log food to fill in your vitamins and minerals.'} />

    <button class="fab" onClick=${addMenu} aria-label="Add to diary"><${Icon} name="plus" size=${28} /></button>
  </div>`;
}

function bioLabel(type) {
  return BIO_TYPES[type]?.name || type;
}
