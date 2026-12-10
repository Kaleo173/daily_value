// The user's own foods (from a nutrition label) and recipes.
import { html, useState } from '../vendor/preact-htm.js';
import * as db from '../db.js';
import { userFoods, finalizeRecipe } from '../foods.js';
import { NUTRIENTS, BY_KEY, LABEL_FIELDS, scaled } from '../nutrients.js';
import { useAsync, useVersion, useCtx } from '../store.js';
import { openSheet, closeSheet, SheetHeader, Icon, toast, confirmDialog, NumInput, Field, Segmented, Empty } from '../ui.js';
import { fmt, fmtAmount, parseNum, uid } from '../util.js';
import { pickIngredient } from './addfood.js';

export function openFoodEditor(opts = {}) {
  return openSheet(() => html`<${FoodEditor} ...${opts} />`, { full: true, title: opts.food ? 'Edit food' : 'New food' });
}
export function openRecipeEditor(recipe) {
  return openSheet(() => html`<${RecipeEditor} recipe=${recipe} />`, { full: true, title: recipe ? 'Edit recipe' : 'New recipe' });
}

// ---- list screen --------------------------------------------------------------
export function MyFoodsView() {
  const v = useVersion();
  const [kind, setKind] = useState('custom');
  const { data } = useAsync(() => userFoods(), [v]);
  const items = (data || []).filter((f) => f.type === kind).sort((a, b) => a.name.localeCompare(b.name));
  const create = () => (kind === 'custom' ? openFoodEditor() : openRecipeEditor());
  const edit = (f) => (f.type === 'custom' ? openFoodEditor({ food: f }) : openRecipeEditor(f));
  return html`<div class="screen">
    <header class="screen-head"><a class="icon-btn" href="#/more" aria-label="Back"><${Icon} name="left" /></a><h1>My foods</h1></header>
    <div class="pad">
      <${Segmented} label="Kind" value=${kind} onChange=${setKind} options=${[{ value: 'custom', label: 'Foods' }, { value: 'recipe', label: 'Recipes' }]} />
    </div>
    ${items.length
      ? html`<ul class="results" role="list">
          ${items.map(
            (f) => html`<li key=${f.key}><button class="result" onClick=${() => edit(f)}>
              <span class="result-name">${f.name}</span>
              <span class="result-sub muted small">${f.type === 'recipe'
                ? `${f.ingredients.length} ingredients, ${fmt(f.servings)} servings, ${fmt(((f.n.kcal || 0) * (f.portions[0]?.g || 0)) / 100)} kcal per serving`
                : `${f.brand ? f.brand + ', ' : ''}${f.portions[0] ? `${fmt(((f.n.kcal || 0) * f.portions[0].g) / 100)} kcal per ${f.portions[0].label}` : ''}`}</span>
            </button></li>`
          )}
        </ul>`
      : html`<${Empty} title=${kind === 'custom' ? 'No foods yet' : 'No recipes yet'}>
          ${kind === 'custom'
            ? 'Add a food by copying the numbers from its Nutrition Facts label.'
            : 'Combine ingredients once, then log servings with one tap.'}
        </${Empty}>`}
    <div class="pad"><button class="btn primary wide" onClick=${create}><${Icon} name="plus" size=${18} />${kind === 'custom' ? 'New food' : 'New recipe'}</button></div>
  </div>`;
}

// ---- custom food editor -------------------------------------------------------------
function FoodEditor({ food, name: name0 = '', barcode }) {
  const serving0 = food?.portions?.[0] || { label: '1 serving', g: 100 };
  const [name, setName] = useState(food?.name || name0);
  const [brand, setBrand] = useState(food?.brand || '');
  const [servingLabel, setServingLabel] = useState(serving0.label);
  const [servingG, setServingG] = useState(String(Math.round(serving0.g * 100) / 100));
  const [vals, setVals] = useState(() => {
    const o = {};
    if (food) for (const k in food.n) o[k] = String(Math.round(((food.n[k] * serving0.g) / 100) * 1000) / 1000);
    return o;
  });
  const [more, setMore] = useState(false);
  const [error, setError] = useState(null);

  const set = (k) => (v) => setVals({ ...vals, [k]: v });
  const extra = NUTRIENTS.filter((n) => !n.derived && !LABEL_FIELDS.includes(n.k));

  const save = async () => {
    const g = parseNum(servingG);
    const kcal = parseNum(vals.kcal);
    if (!name.trim()) return setError('Give the food a name.');
    if (!g || g <= 0) return setError('Enter the serving weight in grams. It is on the label next to the serving size.');
    if (kcal == null) return setError('Enter the calories per serving.');
    const n = {};
    for (const [k, s] of Object.entries(vals)) {
      const v = parseNum(s);
      if (v != null && v >= 0) n[k] = (v * 100) / g;
    }
    const saved = {
      ...(food || {}),
      key: food?.key || `custom:${uid()}`,
      type: 'custom',
      name: name.trim(),
      brand: brand.trim(),
      barcode: food?.barcode || barcode || undefined,
      n,
      portions: [{ label: servingLabel.trim() || '1 serving', g }],
      createdAt: food?.createdAt || Date.now(),
      updatedAt: Date.now(),
    };
    await db.put('foods', saved);
    closeSheet(saved);
    toast(food ? 'Food saved' : 'Food created');
  };

  const remove = async () => {
    if (!(await confirmDialog('Delete this food?', 'Diary entries that used it keep their numbers.', { confirmLabel: 'Delete', danger: true }))) return;
    await db.del('foods', food.key);
    closeSheet(null);
    toast('Food deleted');
  };

  const row = (k) => {
    const def = BY_KEY[k];
    return html`<div class=${`nf-row ${def.sub ? 'is-sub' : ''}`}>
      <span>${def.name}</span>
      <${NumInput} value=${vals[k] ?? ''} onValue=${set(k)} unit=${def.unit} label=${def.name} placeholder="–" />
    </div>`;
  };

  return html`<div class="page-sheet">
    <${SheetHeader} title=${food ? 'Edit food' : 'New food'} back=${true} />
    <div class="sheet-scroll pad stack">
      <${Field} label="Name"><input type="text" value=${name} onInput=${(e) => setName(e.currentTarget.value)} data-autofocus placeholder="e.g. Protein bar, chocolate" /></${Field}>
      <${Field} label="Brand (optional)"><input type="text" value=${brand} onInput=${(e) => setBrand(e.currentTarget.value)} /></${Field}>
      <div class="two-col">
        <${Field} label="Serving size"><input type="text" value=${servingLabel} onInput=${(e) => setServingLabel(e.currentTarget.value)} placeholder="1 bar" /></${Field}>
        <${Field} label="Serving weight"><${NumInput} value=${servingG} onValue=${setServingG} unit="g" label="Serving weight in grams" /></${Field}>
      </div>
      ${barcode || food?.barcode ? html`<p class="muted small">Barcode ${barcode || food.barcode}</p>` : null}
      <section class="label nf-form" aria-label="Nutrition per serving">
        <h2 class="label-title">Per serving</h2>
        ${LABEL_FIELDS.map(row)}
        <button class="link-btn" onClick=${() => setMore(!more)}>${more ? 'Hide other nutrients' : 'Add vitamins, minerals and more'}</button>
        ${more ? extra.map((n) => row(n.k)) : null}
      </section>
      ${error ? html`<p class="error" role="alert">${error}</p>` : null}
    </div>
    <footer class="sheet-foot">
      ${food ? html`<button class="btn ghost danger-text" onClick=${remove}><${Icon} name="trash" size=${18} />Delete</button>` : null}
      <button class="btn primary grow" onClick=${save}>${food ? 'Save food' : 'Create food'}</button>
    </footer>
  </div>`;
}

// ---- recipe editor ------------------------------------------------------------------
function RecipeEditor({ recipe }) {
  const ctx = useCtx();
  const [name, setName] = useState(recipe?.name || '');
  const [servings, setServings] = useState(String(recipe?.servings || 4));
  const [ings, setIngs] = useState(recipe?.ingredients || []);
  const [error, setError] = useState(null);

  const nServ = Math.max(1, parseNum(servings) || 1);
  const preview = finalizeRecipe({ ingredients: ings, servings: nServ });
  const perServing = scaled(preview.n, preview.totalGrams / nServ);

  const add = async () => {
    const ing = await pickIngredient();
    if (ing) setIngs([...ings, { ...ing, id: uid() }]);
  };
  const removeIng = (id) => setIngs(ings.filter((i) => i.id !== id));

  const save = async () => {
    if (!name.trim()) return setError('Give the recipe a name.');
    if (!ings.length) return setError('Add at least one ingredient.');
    const saved = finalizeRecipe({
      ...(recipe || {}),
      key: recipe?.key || `recipe:${uid()}`,
      name: name.trim(),
      servings: nServ,
      ingredients: ings,
      createdAt: recipe?.createdAt || Date.now(),
    });
    await db.put('foods', saved);
    closeSheet(saved);
    toast(recipe ? 'Recipe saved' : 'Recipe created');
  };

  const remove = async () => {
    if (!(await confirmDialog('Delete this recipe?', 'Diary entries that used it keep their numbers.', { confirmLabel: 'Delete', danger: true }))) return;
    await db.del('foods', recipe.key);
    closeSheet(null);
    toast('Recipe deleted');
  };

  return html`<div class="page-sheet">
    <${SheetHeader} title=${recipe ? 'Edit recipe' : 'New recipe'} back=${true} />
    <div class="sheet-scroll pad stack">
      <${Field} label="Name"><input type="text" value=${name} onInput=${(e) => setName(e.currentTarget.value)} data-autofocus placeholder="e.g. Overnight oats" /></${Field}>
      <${Field} label="Servings it makes"><${NumInput} value=${servings} onValue=${setServings} label="Servings" /></${Field}>
      <section>
        <h2 class="list-head">Ingredients</h2>
        ${ings.length
          ? html`<ul class="ing-list" role="list">
              ${ings.map(
                (i) => html`<li key=${i.id} class="ing">
                  <span class="ing-main"><span>${i.name}</span><span class="muted small">${fmtAmount(i.qty)} × ${i.portion.label}, ${fmtAmount(i.grams)} g</span></span>
                  <span class="num">${fmt(((i.n.kcal || 0) * i.grams) / 100)}</span>
                  <button class="icon-btn" aria-label=${`Remove ${i.name}`} onClick=${() => removeIng(i.id)}><${Icon} name="close" size=${18} /></button>
                </li>`
              )}
            </ul>`
          : html`<p class="muted">No ingredients yet.</p>`}
        <button class="btn ghost wide" onClick=${add}><${Icon} name="plus" size=${18} />Add ingredient</button>
      </section>
      ${ings.length
        ? html`<section class="recipe-sum">
            <h2 class="list-head">Per serving</h2>
            <p><span class="big-num">${fmt(perServing.kcal || 0)}</span> kcal</p>
            <p class="food-macros">
              <span><span class="macro-key" style="background:var(--protein)"></span>Protein <strong>${fmt(perServing.prot || 0, 1)} g</strong></span>
              <span><span class="macro-key" style="background:var(--carbs)"></span>${ctx.profile.netCarbs ? 'Net carbs' : 'Carbs'} <strong>${fmt((ctx.profile.netCarbs ? perServing.netcarb : perServing.carb) || 0, 1)} g</strong></span>
              <span><span class="macro-key" style="background:var(--fat)"></span>Fat <strong>${fmt(perServing.fat || 0, 1)} g</strong></span>
            </p>
            <p class="muted small">${fmtAmount(preview.totalGrams / nServ)} g per serving, ${fmtAmount(preview.totalGrams)} g total</p>
          </section>`
        : null}
      ${error ? html`<p class="error" role="alert">${error}</p>` : null}
    </div>
    <footer class="sheet-foot">
      ${recipe ? html`<button class="btn ghost danger-text" onClick=${remove}><${Icon} name="trash" size=${18} />Delete</button>` : null}
      <button class="btn primary grow" onClick=${save}>${recipe ? 'Save recipe' : 'Create recipe'}</button>
    </footer>
  </div>`;
}
