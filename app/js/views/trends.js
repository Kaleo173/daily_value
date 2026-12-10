// Trends: energy, macros, weight, any nutrient or biometric over time, and an averages report.
import { html, useState } from '../vendor/preact-htm.js';
import * as db from '../db.js';
import { NUTRIENTS, BY_KEY, totalsFor, exerciseKcal, macroSplit, withDerived } from '../nutrients.js';
import { BIO_TYPES, bioDisplay, bioDp } from '../profile.js';
import { useCtx, useAsync, useVersion } from '../store.js';
import { Segmented, Empty } from '../ui.js';
import { fmt, todayISO, dateRange } from '../util.js';
import { BarChart, LineChart, SplitBar, TableView } from '../charts.js';
import { NutrientPanel, knownKeys } from './common.js';

const RANGES = [
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
  { value: 365, label: 'Year' },
];

async function loadRange(days) {
  const dates = dateRange(todayISO(), days);
  const [entries, bio] = await Promise.all([db.entriesBetween(dates[0], dates[dates.length - 1]), db.bioBetween(dates[0], dates[dates.length - 1])]);
  const byDay = new Map();
  for (const e of entries) {
    if (!byDay.has(e.date)) byDay.set(e.date, []);
    byDay.get(e.date).push(e);
  }
  const daily = dates.map((d) => {
    const rows = byDay.get(d) || [];
    const foods = rows.filter((r) => r.type === 'food');
    return { date: d, logged: foods.length > 0, totals: totalsFor(rows), burned: exerciseKcal(rows), maps: foods.map((f) => f.n) };
  });
  return { dates, daily, bio };
}

function movingAverage(values, window = 7) {
  // Average of readings within the trailing window (readings can be sparse).
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - window + 1), i + 1).filter((v) => v != null);
    return values[i] == null || !slice.length ? null : slice.reduce((a, b) => a + b, 0) / slice.length;
  });
}

export function TrendsView() {
  const ctx = useCtx();
  const v = useVersion();
  const [days, setDays] = useState(30);
  const [nutrient, setNutrient] = useState('fiber');
  const [bioType, setBioType] = useState('glucose');
  const { data, loading } = useAsync(() => loadRange(days), [days, v]);
  const units = ctx.profile.units;

  const head = html`<header class="screen-head"><h1>Trends</h1></header>
    <div class="pad filter-row"><${Segmented} label="Date range" value=${days} onChange=${setDays} options=${RANGES} small /></div>`;
  if (!data) return html`<div class="screen">${head}</div>`;

  const { dates, daily, bio } = data;
  const logged = daily.filter((d) => d.logged);
  const kcal = daily.map((d) => (d.logged ? Math.round(d.totals.kcal || 0) : null));
  const avg = (k) => (logged.length ? logged.reduce((s, d) => s + (d.totals[k] || 0), 0) / logged.length : 0);
  const avgTotals = {};
  if (logged.length) {
    for (const n of NUTRIENTS) if (!n.derived) avgTotals[n.k] = avg(n.k);
    withDerived(avgTotals);
  }
  const split = macroSplit(avgTotals);

  // Weight: latest reading per day, plus a 7-day trend line.
  const weightByDay = new Map();
  for (const b of bio.filter((b) => b.type === 'weight').sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))) {
    weightByDay.set(b.date, bioDisplay('weight', b.value, units));
  }
  const weights = dates.map((d) => weightByDay.get(d) ?? null);
  const weightCount = weights.filter((w) => w != null).length;

  const nDef = BY_KEY[nutrient];
  const nVals = daily.map((d) => (d.logged ? d.totals[nutrient] || 0 : null));
  const nTarget = ctx.targets[nutrient]?.min || ctx.targets[nutrient]?.max || null;

  const bDef = BIO_TYPES[bioType];
  const bByDay = new Map();
  for (const b of bio.filter((b) => b.type === bioType).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))) bByDay.set(b.date, b);
  const bSeries = bDef.pair
    ? [
        { name: 'Systolic', values: dates.map((d) => bByDay.get(d)?.value ?? null), color: 'var(--protein)', dp: 0 },
        { name: 'Diastolic', values: dates.map((d) => bByDay.get(d)?.value2 ?? null), color: 'var(--fat)', dp: 0 },
      ]
    : [{ name: bDef.name, values: dates.map((d) => (bByDay.has(d) ? bioDisplay(bioType, bByDay.get(d).value, units) : null)), color: 'var(--series-ink)', dp: bioDp(bioType, units) }];
  const bCount = bSeries[0].values.filter((x) => x != null).length;

  const rangeLabel = RANGES.find((r) => r.value === days).label.toLowerCase();

  return html`<div class=${`screen trends ${loading ? 'is-loading' : ''}`}>
    ${head}

    <section class="card pad">
      <h2 class="chart-title">Energy eaten per day, last ${rangeLabel}</h2>
      ${logged.length
        ? html`<p class="chart-sub muted small">Average ${fmt(avg('kcal'))} kcal on ${logged.length} logged ${logged.length === 1 ? 'day' : 'days'}</p>
            <${BarChart} dates=${dates} values=${kcal} target=${ctx.plan.target} unit="kcal" name="Eaten" />
            <${TableView} dates=${dates} columns=${[{ name: 'kcal', values: kcal }]} />`
        : html`<${Empty} title="No food logged in this range">Log meals in the Diary to see trends here.</${Empty}>`}
    </section>

    ${logged.length
      ? html`<section class="card pad">
          <h2 class="chart-title">Average macros per logged day</h2>
          <div class="macro-avg">
            <div><span class="macro-key" style="background:var(--protein)"></span>Protein <strong>${fmt(avgTotals.prot, 0)} g</strong></div>
            <div><span class="macro-key" style="background:var(--carbs)"></span>${ctx.profile.netCarbs ? 'Net carbs' : 'Carbs'} <strong>${fmt(ctx.profile.netCarbs ? avgTotals.netcarb : avgTotals.carb, 0)} g</strong></div>
            <div><span class="macro-key" style="background:var(--fat)"></span>Fat <strong>${fmt(avgTotals.fat, 0)} g</strong></div>
          </div>
          <${SplitBar} label="Calories from" parts=${[
            { name: 'Protein', value: split.p, color: 'var(--protein)' },
            { name: 'Carbs', value: split.c, color: 'var(--carbs)' },
            { name: 'Fat', value: split.f, color: 'var(--fat)' },
          ]} />
        </section>`
      : null}

    <section class="card pad">
      <h2 class="chart-title">Weight, last ${rangeLabel}</h2>
      ${weightCount >= 2
        ? html`<${LineChart} dates=${dates} unit=${BIO_TYPES.weight.unit(units)} series=${[
              { name: 'Weigh-ins', values: weights, color: 'var(--series-ink)', dp: 1 },
              { name: '7-day average', values: movingAverage(weights), color: 'var(--fat)', dp: 1, noDots: true },
            ]} />
            <${TableView} dates=${dates} columns=${[{ name: BIO_TYPES.weight.unit(units), values: weights, dp: 1 }]} />`
        : html`<p class="muted">${weightCount === 1 ? 'One weigh-in so far. Add another to see a trend.' : 'No weigh-ins in this range. Add them from the Diary or Biometrics.'}</p>`}
    </section>

    <section class="card pad">
      <div class="chart-pick">
        <h2 class="chart-title">Nutrient per day</h2>
        <select value=${nutrient} onChange=${(e) => setNutrient(e.currentTarget.value)} aria-label="Nutrient">
          ${NUTRIENTS.map((n) => html`<option value=${n.k}>${n.name}</option>`)}
        </select>
      </div>
      ${logged.length
        ? html`<p class="chart-sub muted small">Average ${fmt(avg(nutrient) || avgTotals[nutrient] || 0, nDef.dp)} ${nDef.unit}${nTarget ? `, target ${fmt(nTarget, nDef.dp)} ${nDef.unit}` : ''}</p>
            <${BarChart} dates=${dates} values=${nVals} target=${nTarget} unit=${nDef.unit} dp=${nDef.dp} name=${nDef.name} />
            <${TableView} dates=${dates} columns=${[{ name: nDef.unit, values: nVals, dp: nDef.dp }]} />`
        : html`<p class="muted">No food logged in this range.</p>`}
    </section>

    <section class="card pad">
      <div class="chart-pick">
        <h2 class="chart-title">Biometric</h2>
        <select value=${bioType} onChange=${(e) => setBioType(e.currentTarget.value)} aria-label="Biometric">
          ${Object.entries(BIO_TYPES).filter(([k]) => k !== 'weight').map(([k, t]) => html`<option value=${k}>${t.name}</option>`)}
        </select>
      </div>
      ${bCount >= 2
        ? html`<${LineChart} dates=${dates} series=${bSeries} unit=${bDef.unit(units)} />
            <${TableView} dates=${dates} columns=${bSeries.map((s) => ({ name: s.name, values: s.values, dp: s.dp }))} />`
        : html`<p class="muted">${bCount === 1 ? 'One reading so far. Add another to see a trend.' : `No ${bDef.name.toLowerCase()} readings in this range.`}</p>`}
    </section>

    ${logged.length
      ? html`<${NutrientPanel} totals=${avgTotals} targets=${ctx.targets} known=${knownKeys(logged.flatMap((d) => d.maps))}
          title=${`Daily average, ${logged.length} logged ${logged.length === 1 ? 'day' : 'days'}`} note="Only days with food logged are counted." />`
      : null}
  </div>`;
}
