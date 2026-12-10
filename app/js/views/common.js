// Pieces shared by several screens: the nutrient label and macro rows.
import { html, useState } from '../vendor/preact-htm.js';
import { NUTRIENTS, GROUPS, BY_KEY, status } from '../nutrients.js';
import { Bar, Icon } from '../ui.js';
import { fmt, cls } from '../util.js';

const COLLAPSE_KEY = 'dv-collapsed-groups';
function loadCollapsed() {
  try {
    return new Set(JSON.parse(localStorage.getItem(COLLAPSE_KEY) || '[]'));
  } catch {
    return new Set();
  }
}

export function StatusMark({ state }) {
  if (state === 'met') return html`<span class="mark is-met" title="Target reached"><${Icon} name="check" size=${14} /><span class="sr-only">target reached</span></span>`;
  if (state === 'over') return html`<span class="mark is-over" title="Above the upper limit">!<span class="sr-only">above the upper limit</span></span>`;
  return html`<span class="mark"></span>`;
}

function Row({ def, value, target, hasData }) {
  const st = status(value, target);
  const pct = st.pct == null ? null : Math.round(st.pct * 100);
  return html`<div class=${cls('label-row', def.sub && 'is-sub', `is-${st.state}`)}>
    <span class="lr-name">${def.name}</span>
    <span class="lr-amt">${hasData ? `${fmt(value || 0, def.dp)} ${def.unit}` : html`<span class="muted">no data</span>`}</span>
    <span class="lr-pct">${pct == null ? '' : `${fmt(pct)}%`}<${StatusMark} state=${st.state} /></span>
    <${Bar} value=${value} target=${target} state=${st.state} />
  </div>`;
}

/**
 * Nutrition-facts style panel. `totals` are amounts; `targets` the day's targets.
 * `known` (optional Set) marks which nutrients have data at all, to show "no data".
 */
export function NutrientPanel({ totals, targets, known, title = 'Nutrients', note }) {
  const [collapsed, setCollapsed] = useState(loadCollapsed);
  const [showAmino, setShowAmino] = useState(false);
  const toggle = (g) => {
    const next = new Set(collapsed);
    next.has(g) ? next.delete(g) : next.add(g);
    setCollapsed(next);
    localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...next]));
  };
  return html`<section class="label" aria-label=${title}>
    <h2 class="label-title">${title}</h2>
    ${note ? html`<p class="label-note muted small">${note}</p>` : null}
    ${GROUPS.map((g) => {
      const defs = NUTRIENTS.filter((n) => n.group === g && (!n.amino || showAmino));
      const open = !collapsed.has(g);
      return html`<div class="label-group">
        <button class="label-group-head" aria-expanded=${open} onClick=${() => toggle(g)}>
          <span>${g}</span><${Icon} name=${open ? 'down' : 'right'} size=${18} />
        </button>
        ${open
          ? html`<div class="label-rows">
              ${defs.map(
                (def) => html`<${Row} key=${def.k} def=${def} value=${totals[def.k]} target=${targets?.[def.k]}
                  hasData=${!known || known.has(def.k) || (def.k === 'netcarb' && known.has('carb'))} />`
              )}
              ${g === 'Protein'
                ? html`<button class="link-btn small" onClick=${() => setShowAmino(!showAmino)}>
                    ${showAmino ? 'Hide amino acids' : 'Show amino acids'}
                  </button>`
                : null}
            </div>`
          : null}
      </div>`;
    })}
  </section>`;
}

/** Energy + macro progress rows for the top of the diary. */
export function MacroRows({ totals, targets, netCarbs }) {
  const carbKey = netCarbs ? 'netcarb' : 'carb';
  const rows = [
    { k: 'prot', name: 'Protein', color: 'protein' },
    { k: carbKey, name: netCarbs ? 'Net carbs' : 'Carbs', color: 'carbs' },
    { k: 'fat', name: 'Fat', color: 'fat' },
  ];
  return html`<div class="macro-rows">
    ${rows.map((r) => {
      const t = targets[r.k];
      const st = status(totals[r.k], t);
      return html`<div class="macro-row">
        <span class="macro-key" style=${`background:var(--${r.color})`}></span>
        <span class="macro-name">${r.name}</span>
        <span class="macro-amt"><strong>${fmt(totals[r.k] || 0)}</strong>${t?.min ? html` / ${fmt(t.min)}` : null} g</span>
        <${Bar} value=${totals[r.k]} target=${t} color=${r.color} />
        <span class="sr-only">${st.pct != null ? `${Math.round(st.pct * 100)}% of target` : ''}</span>
      </div>`;
    })}
  </div>`;
}

/** Which nutrient keys have data in any of the given per-100 g maps. */
export function knownKeys(maps) {
  const s = new Set();
  for (const m of maps) for (const k in m) s.add(k);
  return s;
}

export function nutrientName(k) {
  return BY_KEY[k]?.name || k;
}
