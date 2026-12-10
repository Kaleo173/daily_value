// Small SVG charts: daily columns and lines over a date range, with hover/touch readouts
// and a table view so no value is reachable only by hovering.
import { html, useState, useRef } from './vendor/preact-htm.js';
import { fmt, formatShortDate } from './util.js';

const W = 340;
const PAD = { l: 38, r: 10, t: 14, b: 24 };

function niceScale(min, max, count = 4) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    min = 0;
    max = 1;
  }
  if (min === max) {
    const d = Math.abs(min) * 0.1 || 1;
    min -= d;
    max += d;
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const r = raw / mag;
  const step = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toFixed(10)));
  return { lo, hi, ticks };
}

const compact = (v) => (Math.abs(v) >= 10000 ? `${fmt(v / 1000, 0)}K` : fmt(v, Math.abs(v) < 10 && v % 1 ? 1 : 0));

function xLabels(dates, xAt) {
  const n = dates.length;
  if (!n) return null;
  const idx = n === 1 ? [0] : n <= 3 ? dates.map((_, i) => i) : [0, Math.floor((n - 1) / 2), n - 1];
  return idx.map(
    (i, k) => html`<text class="chart-x" x=${xAt(i)} y="0"
      text-anchor=${k === 0 && idx.length > 1 ? 'start' : k === idx.length - 1 && idx.length > 1 ? 'end' : 'middle'}>${formatShortDate(dates[i])}</text>`
  );
}

function Tooltip({ x, title, rows }) {
  const left = Math.min(88, Math.max(12, (x / W) * 100));
  return html`<div class="chart-tip" style=${`left:${left}%`}>
    ${rows.map(
      (r) => html`<div class="chart-tip-row">
        ${r.color ? html`<span class="tip-key" style=${`background:${r.color}`}></span>` : null}
        <strong>${r.value}</strong> <span class="muted">${r.label}</span>
      </div>`
    )}
    <div class="muted small">${title}</div>
  </div>`;
}

export function TableView({ dates, columns }) {
  return html`<details class="chart-table">
    <summary>Show as table</summary>
    <table>
      <thead><tr><th>Date</th>${columns.map((c) => html`<th class="num">${c.name}</th>`)}</tr></thead>
      <tbody>
        ${dates
          .map((d, i) => ({ d, i }))
          .filter(({ i }) => columns.some((c) => c.values[i] != null))
          .reverse()
          .map(
            ({ d, i }) => html`<tr><td>${formatShortDate(d)}</td>${columns.map(
              (c) => html`<td class="num">${c.values[i] == null ? '–' : fmt(c.values[i], c.dp ?? 0)}</td>`
            )}</tr>`
          )}
      </tbody>
    </table>
  </details>`;
}

/** Daily columns from a zero baseline, with an optional target line. */
export function BarChart({ dates, values, target, targetLabel = 'Target', height = 170, color = 'var(--series-ink)', unit = '', dp = 0, name = 'Value', label }) {
  const [active, setActive] = useState(null);
  const H = height;
  const pw = W - PAD.l - PAD.r;
  const ph = H - PAD.t - PAD.b;
  const vals = values.map((v) => v ?? 0);
  const maxV = Math.max(...vals, target || 0, 0);
  const { hi, ticks } = niceScale(0, maxV || 1);
  const y = (v) => PAD.t + ph - (v / hi) * ph;
  const n = dates.length;
  const slot = pw / n;
  const bw = Math.min(24, Math.max(1.5, slot - 2));
  const xAt = (i) => PAD.l + i * slot + slot / 2;

  const bars = [];
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (!v) continue;
    const x0 = xAt(i) - bw / 2;
    const top = y(v);
    const base = y(0);
    const r = Math.min(4, bw / 2, base - top);
    const d = `M${x0},${base}L${x0},${top + r}Q${x0},${top} ${x0 + r},${top}L${x0 + bw - r},${top}Q${x0 + bw},${top} ${x0 + bw},${top + r}L${x0 + bw},${base}Z`;
    bars.push(html`<path d=${d} fill=${color} class=${active === i ? 'is-active' : ''} />`);
  }

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const i = Math.floor((px - PAD.l) / slot);
    setActive(i >= 0 && i < n ? i : null);
  };

  return html`<div class="chart">
    <svg viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${label || name}
        onPointerMove=${onMove} onPointerDown=${onMove} onPointerLeave=${() => setActive(null)}>
      ${ticks.map(
        (t) => html`<line class=${t === 0 ? 'chart-axis' : 'chart-grid'} x1=${PAD.l} x2=${W - PAD.r} y1=${y(t)} y2=${y(t)} />
          <text class="chart-y" x=${PAD.l - 6} y=${y(t)} dy="0.32em" text-anchor="end">${compact(t)}</text>`
      )}
      ${bars}
      ${target
        ? html`<line class="chart-target" x1=${PAD.l} x2=${W - PAD.r} y1=${y(target)} y2=${y(target)} />
            <text class="chart-target-label" x=${W - PAD.r} y=${y(target) - 5} text-anchor="end">${targetLabel} ${fmt(target, dp)}</text>`
        : null}
      <g transform=${`translate(0, ${H - 6})`}>${xLabels(dates, xAt)}</g>
    </svg>
    ${active != null
      ? html`<${Tooltip} x=${xAt(active)} title=${formatShortDate(dates[active])}
          rows=${[{ value: values[active] == null ? 'No entries' : `${fmt(values[active], dp)} ${unit}`, label: values[active] == null ? '' : name }]} />`
      : null}
  </div>`;
}

/**
 * Lines over a date range. series: [{ name, values (aligned with dates, null = no reading), color, dp }]
 * Points are joined across gaps so sparse readings (weekly weigh-ins) still form a line.
 */
export function LineChart({ dates, series, target, height = 170, unit = '', label, zeroBased = false }) {
  const [active, setActive] = useState(null);
  const H = height;
  const pw = W - PAD.l - PAD.r;
  const ph = H - PAD.t - PAD.b;
  const n = dates.length;
  const all = series.flatMap((s) => s.values.filter((v) => v != null));
  if (target != null) all.push(target);
  let min = all.length ? Math.min(...all) : 0;
  let max = all.length ? Math.max(...all) : 1;
  if (zeroBased) min = Math.min(0, min);
  const span = max - min || Math.abs(max) * 0.1 || 1;
  if (!zeroBased) min -= span * 0.08;
  max += span * 0.08;
  const { lo, hi, ticks } = niceScale(min, max);
  const y = (v) => PAD.t + ph - ((v - lo) / (hi - lo)) * ph;
  const xAt = (i) => (n <= 1 ? PAD.l + pw / 2 : PAD.l + (i / (n - 1)) * pw);

  const lines = series.map((s) => {
    const pts = s.values.map((v, i) => (v == null ? null : [xAt(i), y(v)])).filter(Boolean);
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
    const showDots = pts.length <= 31 && !s.noDots;
    const last = pts[pts.length - 1];
    return html`<g>
      ${pts.length > 1 ? html`<path d=${d} fill="none" stroke=${s.color} stroke-width=${s.width || 2} stroke-linejoin="round" stroke-linecap="round" opacity=${s.faint ? 0.55 : 1} />` : null}
      ${showDots ? pts.map((p) => html`<circle cx=${p[0]} cy=${p[1]} r="4" fill=${s.color} class="chart-dot" />`) : null}
      ${!showDots && last ? html`<circle cx=${last[0]} cy=${last[1]} r="4" fill=${s.color} class="chart-dot" />` : null}
    </g>`;
  });

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < n; i++) {
      if (!series.some((s) => s.values[i] != null)) continue;
      const d = Math.abs(xAt(i) - px);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    setActive(best);
  };

  return html`<div class="chart">
    ${series.length > 1
      ? html`<div class="chart-legend">${series.map(
          (s) => html`<span><span class="legend-line" style=${`background:${s.color};opacity:${s.faint ? 0.55 : 1}`}></span>${s.name}</span>`
        )}</div>`
      : null}
    <svg viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${label || series[0]?.name}
        onPointerMove=${onMove} onPointerDown=${onMove} onPointerLeave=${() => setActive(null)}>
      ${ticks.map(
        (t) => html`<line class="chart-grid" x1=${PAD.l} x2=${W - PAD.r} y1=${y(t)} y2=${y(t)} />
          <text class="chart-y" x=${PAD.l - 6} y=${y(t)} dy="0.32em" text-anchor="end">${compact(t)}</text>`
      )}
      ${target != null
        ? html`<line class="chart-target" x1=${PAD.l} x2=${W - PAD.r} y1=${y(target)} y2=${y(target)} />
            <text class="chart-target-label" x=${W - PAD.r} y=${y(target) - 5} text-anchor="end">Goal ${fmt(target, 1)}</text>`
        : null}
      ${active != null ? html`<line class="chart-cross" x1=${xAt(active)} x2=${xAt(active)} y1=${PAD.t} y2=${H - PAD.b} />` : null}
      ${lines}
      <g transform=${`translate(0, ${H - 6})`}>${xLabels(dates, xAt)}</g>
    </svg>
    ${active != null
      ? html`<${Tooltip} x=${xAt(active)} title=${formatShortDate(dates[active])}
          rows=${series
            .filter((s) => s.values[active] != null)
            .map((s) => ({ value: `${fmt(s.values[active], s.dp ?? 1)} ${unit}`, label: s.name, color: series.length > 1 ? s.color : null }))} />`
      : null}
  </div>`;
}

/** One whole split into parts (macro energy split). parts: [{ name, value, color }] */
export function SplitBar({ parts, label }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return html`<div class="split is-empty" aria-label=${label}></div>`;
  return html`<div class="split-wrap">
    <div class="split" role="img" aria-label=${`${label}: ${parts.map((p) => `${p.name} ${Math.round((p.value / total) * 100)}%`).join(', ')}`}>
      ${parts.map((p) => (p.value > 0 ? html`<span style=${`flex:${p.value} 1 0;background:${p.color}`}></span>` : null))}
    </div>
    <div class="split-legend">
      ${parts.map(
        (p) => html`<span><span class="legend-swatch" style=${`background:${p.color}`}></span>${p.name} <strong>${Math.round((p.value / total) * 100)}%</strong></span>`
      )}
    </div>
  </div>`;
}
