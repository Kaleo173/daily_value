// Biometric readings: weight, blood pressure, glucose, ketones, sleep and more.
import { html, useState } from '../vendor/preact-htm.js';
import * as db from '../db.js';
import { BIO_TYPES, bioDisplay, bioParse, bioDp } from '../profile.js';
import { useCtx, useAsync, useVersion } from '../store.js';
import { openSheet, closeSheet, SheetHeader, Icon, toast, confirmDialog, NumInput, Field, Empty } from '../ui.js';
import { fmt, parseNum, uid, nowTimeHM, todayISO, formatDay, cls, dateRange } from '../util.js';
import { LineChart, TableView } from '../charts.js';

export function openBioSheet({ date, entry, type } = {}) {
  return openSheet(() => html`<${BioEditor} date=${date || todayISO()} entry=${entry} type0=${type} />`, { title: entry ? 'Edit reading' : 'Add biometric' });
}

export function bioText(row, units) {
  const t = BIO_TYPES[row.type];
  if (!t) return String(row.value);
  if (row.type === 'bp') return `${fmt(row.value)}/${fmt(row.value2)} mmHg`;
  return `${fmt(bioDisplay(row.type, row.value, units), bioDp(row.type, units))} ${t.unit(units)}`;
}

function BioEditor({ date, entry, type0 }) {
  const ctx = useCtx();
  const units = ctx.profile.units;
  const [type, setType] = useState(entry?.type || type0 || 'weight');
  const dp = bioDp(type, units);
  const [v1, setV1] = useState(entry ? String(Number(bioDisplay(entry.type, entry.value, units).toFixed(dp))) : '');
  const [v2, setV2] = useState(entry?.value2 != null ? String(entry.value2) : '');
  const [day, setDay] = useState(entry?.date || date);
  const [time, setTime] = useState(entry?.time || nowTimeHM());
  const [error, setError] = useState(null);
  const def = BIO_TYPES[type];

  const changeType = (t) => {
    setType(t);
    setV1('');
    setV2('');
    setError(null);
  };

  const save = async () => {
    const a = parseNum(v1);
    const b = parseNum(v2);
    if (a == null || a <= 0) return setError(`Enter a ${def.pair ? def.pair[0].toLowerCase() : def.name.toLowerCase()} value above zero.`);
    if (def.pair && (b == null || b <= 0)) return setError('Enter the diastolic value too.');
    const row = {
      id: entry?.id || uid(),
      date: day,
      time,
      type,
      value: bioParse(type, a, units),
      value2: def.pair ? b : undefined,
      createdAt: entry?.createdAt || Date.now(),
    };
    await db.put('bio', row);
    closeSheet(row);
    toast(entry ? 'Reading updated' : `${def.name} saved`);
  };

  const remove = async () => {
    if (!(await confirmDialog('Delete this reading?', null, { confirmLabel: 'Delete', danger: true }))) return;
    await db.del('bio', entry.id);
    closeSheet(null);
    toast('Reading deleted', { action: { label: 'Undo', fn: () => db.put('bio', entry) } });
  };

  return html`<div class="form-sheet">
    <${SheetHeader} title=${entry ? 'Edit reading' : 'Add biometric'} />
    <div class="pad stack">
      ${entry
        ? null
        : html`<div class="chip-wrap" role="radiogroup" aria-label="Measurement">
            ${Object.entries(BIO_TYPES).map(
              ([k, t]) => html`<button role="radio" aria-checked=${type === k} class=${cls('chip', type === k && 'is-on')} onClick=${() => changeType(k)}>${t.name}</button>`
            )}
          </div>`}
      ${def.pair
        ? html`<div class="two-col">
            <${Field} label="Systolic"><${NumInput} value=${v1} onValue=${setV1} unit="mmHg" label="Systolic" autofocus /></${Field}>
            <${Field} label="Diastolic"><${NumInput} value=${v2} onValue=${setV2} unit="mmHg" label="Diastolic" /></${Field}>
          </div>`
        : html`<${Field} label=${def.name}><${NumInput} value=${v1} onValue=${setV1} unit=${def.unit(units)} label=${def.name} autofocus /></${Field}>`}
      <div class="two-col">
        <${Field} label="Date"><input type="date" value=${day} onInput=${(e) => setDay(e.currentTarget.value || day)} /></${Field}>
        <${Field} label="Time"><input type="time" value=${time} onInput=${(e) => setTime(e.currentTarget.value || time)} /></${Field}>
      </div>
      ${error ? html`<p class="error" role="alert">${error}</p>` : null}
    </div>
    <footer class="sheet-foot">
      ${entry ? html`<button class="btn ghost danger-text" onClick=${remove}><${Icon} name="trash" size=${18} />Delete</button>` : null}
      <button class="btn primary grow" onClick=${save}>${entry ? 'Save reading' : 'Save'}</button>
    </footer>
  </div>`;
}

// ---- history screen ---------------------------------------------------------------
export function BiometricsView() {
  const ctx = useCtx();
  const v = useVersion();
  const [type, setType] = useState('weight');
  const units = ctx.profile.units;
  const { data } = useAsync(() => db.bioOfType(type), [type, v]);
  const rows = (data || []).slice().sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));

  const dates = dateRange(todayISO(), 90);
  const byDate = new Map();
  for (const r of rows) if (!byDate.has(r.date)) byDate.set(r.date, r); // latest reading per day
  const def = BIO_TYPES[type];
  const series = def.pair
    ? [
        { name: 'Systolic', values: dates.map((d) => byDate.get(d)?.value ?? null), color: 'var(--protein)', dp: 0 },
        { name: 'Diastolic', values: dates.map((d) => byDate.get(d)?.value2 ?? null), color: 'var(--fat)', dp: 0 },
      ]
    : [{ name: def.name, values: dates.map((d) => (byDate.has(d) ? bioDisplay(type, byDate.get(d).value, units) : null)), color: 'var(--series-ink)', dp: bioDp(type, units) }];
  const hasChart = series.some((s) => s.values.filter((x) => x != null).length >= 2);

  return html`<div class="screen">
    <header class="screen-head"><a class="icon-btn" href="#/more" aria-label="Back"><${Icon} name="left" /></a><h1>Biometrics</h1></header>
    <div class="pad chip-wrap" role="radiogroup" aria-label="Measurement">
      ${Object.entries(BIO_TYPES).map(
        ([k, t]) => html`<button role="radio" aria-checked=${type === k} class=${cls('chip', type === k && 'is-on')} onClick=${() => setType(k)}>${t.name}</button>`
      )}
    </div>
    ${hasChart
      ? html`<section class="card pad">
          <h2 class="chart-title">${def.name}, last 90 days</h2>
          <${LineChart} dates=${dates} series=${series} unit=${def.unit(units)} />
          <${TableView} dates=${dates} columns=${series.map((s) => ({ name: s.name, values: s.values, dp: s.dp }))} />
        </section>`
      : null}
    ${rows.length
      ? html`<ul class="results" role="list">
          ${rows.map(
            (r) => html`<li key=${r.id}><button class="result row-split" onClick=${() => openBioSheet({ entry: r })}>
              <span><span class="result-name">${bioText(r, units)}</span><span class="result-sub muted small">${formatDay(r.date)}, ${r.time}</span></span>
              <${Icon} name="right" size=${18} />
            </button></li>`
          )}
        </ul>`
      : html`<${Empty} title=${`No ${def.name.toLowerCase()} readings yet`}>Readings you add show up here and in Trends.</${Empty}>`}
    <div class="pad"><button class="btn primary wide" onClick=${() => openBioSheet({ type })}><${Icon} name="plus" size=${18} />Add ${def.name.toLowerCase()}</button></div>
  </div>`;
}
