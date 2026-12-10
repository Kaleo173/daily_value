// Food search, serving picker and barcode scanner.
import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import * as db from '../db.js';
import {
  loadUsda, searchFoods, recentFoods, favoriteFoods, userFoods, summarize, getFood,
  searchOFF, lookupBarcode, rememberFood, portionsFor, sourceLabel,
} from '../foods.js';
import { scaled } from '../nutrients.js';
import { useCtx, toggleFavorite, recordFoodUse } from '../store.js';
import { openSheet, closeSheet, SheetHeader, Icon, toast, chooseAction, confirmDialog, NumInput, Empty } from '../ui.js';
import { NutrientPanel, knownKeys } from './common.js';
import { fmt, fmtAmount, parseNum, uid, mealForNow, todayISO, formatDuration, cls } from '../util.js';
import { openFoodEditor } from './myfoods.js';

// ---- public entry points -----------------------------------------------------
export function openAddFood({ date, meal }) {
  return openSheet(() => html`<${FoodSearch} mode="diary" date=${date} meal=${meal} />`, { full: true, title: 'Add food' });
}

/** For recipes: resolves with { key, name, n, qty, portion, grams } or undefined. */
export function pickIngredient() {
  return openSheet(() => html`<${FoodSearch} mode="pick" />`, { full: true, title: 'Add ingredient' });
}

export async function openEditEntry(entry) {
  let food = await getFood(entry.food.key);
  // Fall back to the snapshot stored on the entry (e.g. a deleted custom food).
  if (!food) food = { key: entry.food.key, type: entry.food.type, name: entry.food.name, brand: entry.food.brand, n: entry.n, portions: [entry.portion] };
  return openSheet(() => html`<${FoodAmount} food=${food} mode="edit" entry=${entry} />`, { full: true, title: food.name });
}

export function openFoodAmount(food, opts) {
  return openSheet(() => html`<${FoodAmount} food=${food} ...${opts} />`, { full: true, title: food.name });
}

export function openBarcodeScanner() {
  return openSheet(() => html`<${Scanner} />`, { full: true, title: 'Scan a barcode' });
}

// ---- search ---------------------------------------------------------------------
function ResultList({ items, onPick }) {
  return html`<ul class="results" role="list">
    ${items.map(
      (it) => html`<li key=${it.key}>
        <button class="result" onClick=${() => onPick(it)}>
          <span class="result-name">${it.name}</span>
          <span class="result-sub muted small">
            ${it.sub}${it.kcal100 != null ? html` <span class="result-kcal">${fmt(it.kcal100)} kcal/100 g</span>` : null}
          </span>
        </button>
      </li>`
    )}
  </ul>`;
}

function FoodSearch({ mode, date, meal }) {
  const ctx = useCtx();
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('recent');
  const [results, setResults] = useState(null);
  const [dbState, setDbState] = useState('loading');
  const [online, setOnline] = useState({ state: 'idle', items: [], error: null });
  const [tabItems, setTabItems] = useState([]);
  const inputRef = useRef();

  useEffect(() => {
    loadUsda().then(() => setDbState('ready')).catch(() => setDbState('error'));
  }, []);

  useEffect(() => {
    let alive = true;
    const query = q.trim();
    setOnline({ state: 'idle', items: [], error: null });
    if (!query) {
      setResults(null);
      return;
    }
    const t = setTimeout(() => {
      searchFoods(query)
        .then((r) => alive && setResults(r))
        .catch(() => alive && setResults([]));
    }, 120);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, dbState]);

  useEffect(() => {
    let alive = true;
    (async () => {
      let items = [];
      if (tab === 'recent') items = recentFoods();
      if (tab === 'favorites') items = await favoriteFoods();
      if (tab === 'mine') items = (await userFoods()).filter((f) => f.type !== 'off').map(summarize).sort((a, b) => a.name.localeCompare(b.name));
      if (alive) setTabItems(items);
    })();
    return () => (alive = false);
  }, [tab, ctx]);

  const pickFood = async (food) => {
    if (!food) {
      toast('That food is no longer available.');
      return;
    }
    if (mode === 'pick') {
      const ing = await openFoodAmount(food, { mode: 'ingredient' });
      if (ing) closeSheet(ing);
      return;
    }
    const res = await openFoodAmount(food, { mode: 'add', date, meal });
    if (res?.saved) closeSheet(true);
  };

  const pickSummary = async (it) => pickFood(it.food || (await getFood(it.key)));

  const searchOnline = async () => {
    setOnline({ state: 'loading', items: [], error: null });
    try {
      const foods = await searchOFF(q.trim());
      setOnline({ state: 'done', items: foods.map((f) => ({ ...summarize(f), food: f })), error: null });
    } catch (e) {
      setOnline({ state: 'error', items: [], error: e.message });
    }
  };

  const scan = async () => {
    const code = await openBarcodeScanner();
    if (!code) return;
    try {
      const food = await lookupBarcode(code);
      if (food) return pickFood(food);
      const create = await confirmDialog('Product not found', `No product with barcode ${code} is in Open Food Facts. Create it as your own food?`, { confirmLabel: 'Create food' });
      if (create) {
        const f = await openFoodEditor({ barcode: code });
        if (f) pickFood(f);
      }
    } catch (e) {
      toast(e.message);
    }
  };

  const createFood = async () => {
    const f = await openFoodEditor({ name: q.trim() });
    if (f) pickFood(f);
  };

  const showing = q.trim() ? 'search' : 'tabs';
  return html`<div class="page-sheet">
    <${SheetHeader} title=${mode === 'pick' ? 'Add ingredient' : 'Add food'} back=${true} />
    <div class="search-bar">
      <${Icon} name="search" />
      <input ref=${inputRef} type="search" placeholder="Search foods" value=${q} data-autofocus
        aria-label="Search foods" autocomplete="off" enterkeyhint="search"
        onInput=${(e) => setQ(e.currentTarget.value)} />
      ${q ? html`<button class="icon-btn" aria-label="Clear search" onClick=${() => { setQ(''); inputRef.current?.focus(); }}><${Icon} name="close" size=${18} /></button>` : null}
    </div>
    <div class="quick-actions">
      <button class="chip" onClick=${scan}><${Icon} name="barcode" size=${18} />Scan barcode</button>
      <button class="chip" onClick=${createFood}><${Icon} name="plus" size=${18} />Create food</button>
    </div>

    <div class="sheet-scroll">
      ${showing === 'tabs'
        ? html`
          <div class="tabs" role="tablist">
            ${[['recent', 'Recent'], ['favorites', 'Favorites'], ['mine', 'My foods']].map(
              ([k, label]) => html`<button role="tab" aria-selected=${tab === k} class=${cls('tab', tab === k && 'is-on')} onClick=${() => setTab(k)}>${label}</button>`
            )}
          </div>
          ${tabItems.length
            ? html`<${ResultList} items=${tabItems} onPick=${pickSummary} />`
            : html`<${Empty} title=${tab === 'recent' ? 'Nothing logged yet' : tab === 'favorites' ? 'No favorites yet' : 'No foods of your own yet'}>
                ${tab === 'recent'
                  ? 'Search above. Foods you log show up here for quick re-adding.'
                  : tab === 'favorites'
                    ? 'Tap the star on any food to keep it here.'
                    : 'Create foods from a nutrition label, or build recipes under More.'}
              </${Empty}>`}`
        : html`
          ${dbState === 'loading' && !results ? html`<p class="muted pad">Loading the food database…</p>` : null}
          ${dbState === 'error' ? html`<p class="error pad">The food database didn't load. Check your connection and reopen this screen.</p>` : null}
          ${results && results.length ? html`<${ResultList} items=${results} onPick=${pickSummary} />` : null}
          ${results && !results.length ? html`<p class="muted pad">No matches in the built-in database.</p>` : null}
          <div class="online-block">
            ${online.state === 'idle'
              ? html`<button class="btn ghost wide" onClick=${searchOnline}>Search packaged foods online</button>`
              : null}
            ${online.state === 'loading' ? html`<p class="muted pad">Searching Open Food Facts…</p>` : null}
            ${online.state === 'error' ? html`<p class="error pad">${online.error}</p>` : null}
            ${online.state === 'done'
              ? online.items.length
                ? html`<h3 class="list-head">Packaged foods (Open Food Facts)</h3><${ResultList} items=${online.items} onPick=${pickSummary} />`
                : html`<p class="muted pad">No packaged foods matched. Try fewer words, or create the food yourself.</p>`
              : null}
          </div>`}
    </div>
  </div>`;
}

// ---- amount / serving --------------------------------------------------------------
function initialServing(food, portions, entry, stat) {
  if (entry) {
    let i = portions.findIndex((p) => p.label === entry.portion.label && Math.abs(p.g - entry.portion.g) < 0.01);
    if (i < 0) {
      portions.unshift(entry.portion);
      i = 0;
    }
    return [i, entry.qty];
  }
  if (stat) {
    const i = portions.findIndex((p) => p.label === stat.portion);
    if (i >= 0) return [i, stat.qty];
  }
  if (food.portions?.length) return [0, 1];
  return [portions.findIndex((p) => p.label === 'g'), 100];
}

function FoodAmount({ food, mode, entry, date, meal: meal0 }) {
  const ctx = useCtx();
  const [portions] = useState(() => portionsFor(food));
  const [init] = useState(() => initialServing(food, portions, entry, ctx.foodStats[food.key]));
  const [pIdx, setPIdx] = useState(init[0]);
  const [qtyStr, setQtyStr] = useState(String(Math.round(init[1] * 100) / 100));
  const [meal, setMeal] = useState(entry?.meal ?? meal0 ?? mealForNow());
  const [busy, setBusy] = useState(false);
  const fav = ctx.favorites.has(food.key);

  const qty = parseNum(qtyStr);
  const portion = portions[pIdx];
  const grams = qty != null && qty > 0 ? qty * portion.g : 0;
  const totals = scaled(food.n || {}, grams);
  const valid = grams > 0;

  const star = async () => {
    await rememberFood(food);
    const on = await toggleFavorite(food.key);
    toast(on ? 'Added to favorites' : 'Removed from favorites');
  };

  const save = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      if (mode === 'ingredient') {
        closeSheet({ key: food.key, name: food.name, n: food.n, qty, portion: { label: portion.label, g: portion.g }, grams });
        return;
      }
      if (mode === 'edit') {
        await db.put('entries', { ...entry, meal, qty, portion: { label: portion.label, g: portion.g }, grams, updatedAt: Date.now() });
        closeSheet({ saved: true });
        toast('Entry updated');
        return;
      }
      // Logging food today while a fast is running: offer to end the fast.
      const fast = date === todayISO() ? await db.activeFast() : null;
      if (fast) {
        const choice = await chooseAction(`You've been fasting for ${formatDuration(Date.now() - fast.start)}`, [
          { label: 'End fast and log food', value: 'end', icon: 'check' },
          { label: 'Log without ending the fast', value: 'keep', icon: 'apple' },
        ]);
        if (!choice) return;
        if (choice === 'end') await db.put('fasts', { ...fast, end: Date.now() });
      }
      const row = {
        id: uid(),
        date,
        type: 'food',
        meal,
        createdAt: Date.now(),
        food: { key: food.key, name: food.name, brand: food.brand || '', type: food.type },
        qty,
        portion: { label: portion.label, g: portion.g },
        grams,
        n: food.n,
      };
      await db.put('entries', row);
      await rememberFood(food);
      await recordFoodUse(food, qty, portion.label);
      closeSheet({ saved: row });
      toast(`Added to ${ctx.profile.meals[meal] || 'diary'}`, { action: { label: 'Undo', fn: () => db.del('entries', row.id) } });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!(await confirmDialog('Delete this entry?', `${food.name} will be removed from your diary.`, { confirmLabel: 'Delete', danger: true }))) return;
    await db.del('entries', entry.id);
    closeSheet({ deleted: true });
    toast('Entry deleted', { action: { label: 'Undo', fn: () => db.put('entries', entry) } });
  };

  const meals = ctx.profile.meals;
  const actionLabel = mode === 'edit' ? 'Save changes' : mode === 'ingredient' ? 'Add to recipe' : `Add to ${meals[meal]}`;

  return html`<div class="page-sheet">
    <${SheetHeader} title=${food.name} sub=${[food.brand, sourceLabel(food)].filter(Boolean).join(', ')} back=${mode !== 'edit'}
      actions=${mode !== 'ingredient'
        ? html`<button class=${cls('icon-btn', fav && 'is-fav')} onClick=${star} aria-pressed=${fav} aria-label=${fav ? 'Remove from favorites' : 'Add to favorites'}>
            <${Icon} name="star" filled=${fav} />
          </button>`
        : null} />
    <div class="sheet-scroll">
      <div class="serving">
        <label class="serving-qty">
          <span class="field-label">Amount</span>
          <${NumInput} value=${qtyStr} onValue=${setQtyStr} label="Amount" autofocus />
        </label>
        <label class="serving-unit">
          <span class="field-label">Serving</span>
          <select value=${pIdx} onChange=${(e) => setPIdx(Number(e.currentTarget.value))}>
            ${portions.map((p, i) => html`<option value=${i}>${p.label}${p.g !== 1 && p.label !== '100 g' ? ` (${fmtAmount(p.g)} g)` : ''}</option>`)}
          </select>
        </label>
      </div>
      ${mode !== 'ingredient'
        ? html`<div class="meal-pick" role="radiogroup" aria-label="Meal">
            ${meals.map(
              (m, i) => html`<button role="radio" aria-checked=${meal === i} class=${cls('chip', meal === i && 'is-on')} onClick=${() => setMeal(i)}>${m}</button>`
            )}
          </div>`
        : null}

      <div class="food-energy">
        <div><span class="big-num">${fmt(totals.kcal || 0)}</span> <span class="muted">kcal</span></div>
        <div class="food-macros">
          <span><span class="macro-key" style="background:var(--protein)"></span>Protein <strong>${fmt(totals.prot || 0, 1)} g</strong></span>
          <span><span class="macro-key" style="background:var(--carbs)"></span>${ctx.profile.netCarbs ? 'Net carbs' : 'Carbs'} <strong>${fmt((ctx.profile.netCarbs ? totals.netcarb : totals.carb) || 0, 1)} g</strong></span>
          <span><span class="macro-key" style="background:var(--fat)"></span>Fat <strong>${fmt(totals.fat || 0, 1)} g</strong></span>
        </div>
        <p class="muted small">${valid ? `${fmtAmount(grams)} g` : 'Enter an amount'}</p>
      </div>

      <${NutrientPanel} totals=${totals} targets=${ctx.targets} known=${knownKeys([food.n || {}])}
        title="Nutrition for this amount" note="Percentages are of your daily targets." />
    </div>
    <footer class="sheet-foot">
      ${mode === 'edit' ? html`<button class="btn ghost danger-text" onClick=${remove}><${Icon} name="trash" size=${18} />Delete</button>` : null}
      <button class="btn primary grow" disabled=${!valid || busy} onClick=${save}>${actionLabel}</button>
    </footer>
  </div>`;
}

// ---- barcode scanner ------------------------------------------------------------
function Scanner() {
  const videoRef = useRef();
  const [err, setErr] = useState(null);
  const [manual, setManual] = useState('');

  useEffect(() => {
    let stream;
    let timer;
    let stopped = false;
    (async () => {
      if (!('BarcodeDetector' in window)) {
        setErr("This browser can't read barcodes from the camera. Type the number printed under the barcode instead.");
        return;
      }
      try {
        const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();
        const tick = async () => {
          if (stopped) return;
          try {
            const codes = await detector.detect(video);
            if (codes.length) {
              navigator.vibrate?.(60);
              closeSheet(codes[0].rawValue);
              return;
            }
          } catch {
            /* frame not ready yet */
          }
          timer = setTimeout(tick, 200);
        };
        tick();
      } catch (e) {
        setErr(
          e.name === 'NotAllowedError'
            ? 'Camera access is blocked. Allow the camera for this app in your browser settings, or type the number below.'
            : "The camera didn't start. Type the number printed under the barcode instead."
        );
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const submit = (e) => {
    e.preventDefault();
    const code = manual.replace(/\D/g, '');
    if (code.length >= 6) closeSheet(code);
  };

  return html`<div class="page-sheet scanner">
    <${SheetHeader} title="Scan a barcode" back=${true} />
    <div class="sheet-scroll">
      ${err
        ? html`<p class="pad">${err}</p>`
        : html`<div class="scanner-view">
            <video ref=${videoRef} playsinline muted></video>
            <div class="scanner-frame" aria-hidden="true"></div>
          </div>
          <p class="muted pad small">Hold the barcode inside the frame. It scans automatically.</p>`}
      <form class="pad manual-code" onSubmit=${submit}>
        <label class="field">
          <span class="field-label">Barcode number</span>
          <input type="text" inputmode="numeric" value=${manual} onInput=${(e) => setManual(e.currentTarget.value)} placeholder="e.g. 012345678905" />
        </label>
        <button class="btn primary" type="submit" disabled=${manual.replace(/\D/g, '').length < 6}>Look up</button>
      </form>
    </div>
  </div>`;
}
