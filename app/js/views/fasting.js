// Intermittent fasting: live timer, goal track with stages, history and stats.
import { html, useState } from '../vendor/preact-htm.js';
import * as db from '../db.js';
import { useCtx, useAsync, useVersion, useTick, saveProfile } from '../store.js';
import { openSheet, closeSheet, SheetHeader, Icon, toast, confirmDialog, NumInput, Field, Toggle, Empty } from '../ui.js';
import {
  fmt, uid, HOUR, formatClock, formatDuration, formatTime, formatDateTime, formatWhen, toLocalInput, fromLocalInput,
  todayISO, addDays, toISODate, dateRange, parseNum, cls,
} from '../util.js';
import { BarChart, TableView } from '../charts.js';

export const GOAL_PRESETS = [13, 16, 18, 20, 24, 36, 48];

// Rough, population-level estimates; shown with a caveat.
export const STAGES = [
  { h: 0, name: 'Fed state', text: 'Digesting your last meal. Blood sugar and insulin are elevated.' },
  { h: 4, name: 'Early fasting', text: 'Insulin falls and your body starts drawing on stored glycogen.' },
  { h: 12, name: 'Fat burning', text: 'Glycogen is running low and fat breakdown ramps up.' },
  { h: 18, name: 'Ketosis', text: 'Ketone production climbs as fat becomes a main fuel.' },
  { h: 24, name: 'Deep ketosis', text: 'Autophagy, the body’s cellular cleanup, is thought to increase from here.' },
  { h: 48, name: 'Extended fast', text: 'Growth hormone rises. Fasts this long are best done with medical guidance.' },
];

export function stageAt(hours) {
  let s = STAGES[0];
  for (const st of STAGES) if (hours >= st.h) s = st;
  return s;
}

async function loadFasting() {
  const all = await db.getAll('fasts');
  all.sort((a, b) => b.start - a.start);
  const active = all.find((f) => f.end == null) || null;
  const done = all.filter((f) => f.end != null);
  const recentFood = [...(await db.entriesOn(todayISO())), ...(await db.entriesOn(addDays(todayISO(), -1)))]
    .filter((e) => e.type === 'food')
    .reduce((m, e) => Math.max(m, e.createdAt), 0);
  return { active, done, lastFoodAt: recentFood || null };
}

function stats(done) {
  const hours = (f) => (f.end - f.start) / HOUR;
  const last10 = done.slice(0, 10);
  const avg = last10.length ? last10.reduce((s, f) => s + hours(f), 0) / last10.length : null;
  const longest = done.reduce((m, f) => Math.max(m, hours(f)), 0);
  // Streak: consecutive days (ending today or yesterday) on which a fast that met its goal ended.
  const metDays = new Set(done.filter((f) => hours(f) >= f.goalHours).map((f) => toISODate(new Date(f.end))));
  let d = metDays.has(todayISO()) ? todayISO() : addDays(todayISO(), -1);
  let streak = 0;
  while (metDays.has(d)) {
    streak++;
    d = addDays(d, -1);
  }
  const since = Date.now() - 30 * 24 * HOUR;
  const met30 = done.filter((f) => f.end >= since && hours(f) >= f.goalHours).length;
  return { avg, longest, streak, met30 };
}

// ---- track ---------------------------------------------------------------------------
function FastTrack({ hours, goal }) {
  // Leave room past the goal so the next stage marker is visible.
  const scale = Math.max(Math.ceil((goal * 1.2) / 4) * 4, Math.ceil((hours + 1) / 4) * 4);
  const pct = (h) => `${Math.min(100, (h / scale) * 100)}%`;
  const goalPos = (goal / scale) * 100;
  const goalAlign = goalPos > 80 ? 'translateX(-100%)' : goalPos < 20 ? 'none' : 'translateX(-50%)';
  const marks = STAGES.filter((s) => s.h > 0 && s.h <= scale && s.h !== goal);
  const reached = hours >= goal;
  return html`<div class="track" role="progressbar" aria-valuemin="0" aria-valuemax=${goal} aria-valuenow=${hours.toFixed(1)}
      aria-label=${`${fmt(hours, 1)} of ${goal} hours`}>
    <div class="track-rail">
      <div class=${cls('track-fill', reached && 'is-done')} style=${`width:${pct(hours)}`}></div>
      ${marks.map((s) => html`<span class="track-tick" style=${`left:${pct(s.h)}`}></span>`)}
      <span class="track-goal" style=${`left:${pct(goal)}`}></span>
    </div>
    <div class="track-labels">
      <span style="left:0%">0</span>
      ${marks.map((s) => html`<span style=${`left:${pct(s.h)}`}>${s.h}</span>`)}
      <span class="is-goal" style=${`left:${pct(goal)};transform:${goalAlign}`}>${goal} h goal</span>
    </div>
  </div>`;
}

// ---- editors ---------------------------------------------------------------------------
function openFastEditor(fast) {
  return openSheet(() => html`<${FastEditor} fast=${fast} />`, { title: 'Edit fast' });
}

function FastEditor({ fast }) {
  const [start, setStart] = useState(toLocalInput(fast.start));
  const [end, setEnd] = useState(fast.end ? toLocalInput(fast.end) : '');
  const [goal, setGoal] = useState(String(fast.goalHours));
  const [error, setError] = useState(null);
  const save = async () => {
    const s = fromLocalInput(start);
    const e = end ? fromLocalInput(end) : null;
    const g = parseNum(goal);
    if (!s) return setError('Enter a start time.');
    if (s > Date.now()) return setError("The start can't be in the future.");
    if (e != null && e <= s) return setError('The end must be after the start.');
    if (!g || g <= 0) return setError('Enter a goal in hours.');
    await db.put('fasts', { ...fast, start: s, end: e, goalHours: g, notified: e ? fast.notified : g === fast.goalHours && fast.notified });
    closeSheet(true);
    toast('Fast updated');
  };
  const remove = async () => {
    if (!(await confirmDialog('Delete this fast?', null, { confirmLabel: 'Delete', danger: true }))) return;
    await db.del('fasts', fast.id);
    closeSheet(null);
    toast('Fast deleted', { action: { label: 'Undo', fn: () => db.put('fasts', fast) } });
  };
  return html`<div class="form-sheet">
    <${SheetHeader} title="Edit fast" />
    <div class="pad stack">
      <${Field} label="Started"><input type="datetime-local" value=${start} onInput=${(e) => setStart(e.currentTarget.value)} /></${Field}>
      <${Field} label="Ended" hint=${fast.end ? null : 'Leave empty while the fast is still running.'}>
        <input type="datetime-local" value=${end} onInput=${(e) => setEnd(e.currentTarget.value)} />
      </${Field}>
      <${Field} label="Goal"><${NumInput} value=${goal} onValue=${setGoal} unit="h" label="Goal in hours" /></${Field}>
      ${error ? html`<p class="error" role="alert">${error}</p>` : null}
    </div>
    <footer class="sheet-foot">
      <button class="btn ghost danger-text" onClick=${remove}><${Icon} name="trash" size=${18} />Delete</button>
      <button class="btn primary grow" onClick=${save}>Save fast</button>
    </footer>
  </div>`;
}

function openStartEarlier(defaultStart, goal) {
  return openSheet(() => html`<${StartEarlier} defaultStart=${defaultStart} goal=${goal} />`, { title: 'Start time' });
}
function StartEarlier({ defaultStart, goal }) {
  const [start, setStart] = useState(toLocalInput(defaultStart));
  const [error, setError] = useState(null);
  const go = async () => {
    const s = fromLocalInput(start);
    if (!s || s > Date.now()) return setError('Pick a time in the past.');
    await db.put('fasts', { id: uid(), start: s, end: null, goalHours: goal });
    closeSheet(true);
    toast('Fast started');
  };
  return html`<div class="form-sheet">
    <${SheetHeader} title="When did your fast start?" />
    <div class="pad stack">
      <${Field} label="Started"><input type="datetime-local" value=${start} onInput=${(e) => setStart(e.currentTarget.value)} data-autofocus /></${Field}>
      ${error ? html`<p class="error" role="alert">${error}</p>` : null}
    </div>
    <footer class="sheet-foot"><button class="btn primary grow" onClick=${go}>Start fast</button></footer>
  </div>`;
}

// ---- view -------------------------------------------------------------------------------
export function FastingView() {
  const ctx = useCtx();
  const v = useVersion();
  const { data } = useAsync(loadFasting, [v]);
  const [customGoal, setCustomGoal] = useState('');
  const active = data?.active;
  useTick(1000, !!active);

  const goal = ctx.profile.fastGoalHours;
  const setGoal = (h) => saveProfile({ fastGoalHours: h });

  const start = async () => {
    await db.put('fasts', { id: uid(), start: Date.now(), end: null, goalHours: goal });
    toast('Fast started');
  };
  const end = async () => {
    const h = (Date.now() - active.start) / HOUR;
    if (h < active.goalHours) {
      const ok = await confirmDialog('End your fast early?', `You're ${formatDuration(active.goalHours * HOUR - (Date.now() - active.start))} short of your ${active.goalHours} h goal.`, { confirmLabel: 'End fast' });
      if (!ok) return;
    }
    await db.put('fasts', { ...active, end: Date.now() });
    toast(`Fast ended at ${formatDuration(Date.now() - active.start)}`, { action: { label: 'Undo', fn: () => db.put('fasts', active) } });
  };

  const notify = async (on) => {
    if (on) {
      if (!('Notification' in window)) return toast("This browser can't show notifications.");
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return toast('Notifications are blocked. Allow them in your browser settings.');
    }
    saveProfile({ notifyFast: on });
  };

  if (!data) return html`<div class="screen"></div>`;
  const s = stats(data.done);
  const dates = dateRange(todayISO(), 14);
  const perDay = new Map();
  for (const f of data.done) {
    const d = toISODate(new Date(f.end));
    perDay.set(d, Math.max(perDay.get(d) || 0, (f.end - f.start) / HOUR));
  }
  const chartVals = dates.map((d) => perDay.get(d) ?? null);

  let body;
  if (active) {
    const ms = Date.now() - active.start;
    const hours = ms / HOUR;
    const goalAt = active.start + active.goalHours * HOUR;
    const st = stageAt(hours);
    body = html`<section class="fast-now">
      <p class="field-label">Fasting since ${formatWhen(active.start)}</p>
      <div class="fast-clock" aria-live="off">${formatClock(ms)}</div>
      <p class="fast-goal">
        ${hours >= active.goalHours
          ? html`<strong class="good-text"><${Icon} name="check" size=${18} /> Goal reached</strong> ${formatDuration(Date.now() - goalAt)} ago`
          : html`${formatDuration(goalAt - Date.now())} to your ${active.goalHours} h goal, at ${formatTime(goalAt)}`}
      </p>
      <${FastTrack} hours=${hours} goal=${active.goalHours} />
      <div class="stage">
        <p class="stage-name">${st.name}</p>
        <p class="muted">${st.text}</p>
      </div>
      <div class="btn-row">
        <button class="btn primary grow" onClick=${end}>End fast</button>
        <button class="btn ghost" onClick=${() => openFastEditor(active)}><${Icon} name="edit" size=${18} />Edit</button>
      </div>
    </section>`;
  } else {
    const last = data.done[0];
    body = html`<section class="fast-now">
      <p class="field-label">Not fasting</p>
      <div class="fast-clock is-idle">${data.lastFoodAt ? formatClock(Date.now() - data.lastFoodAt).replace(/:\d\d$/, '') : '0:00'}</div>
      <p class="fast-goal muted">${data.lastFoodAt ? `since you last logged food, at ${formatTime(data.lastFoodAt)}` : 'No food logged today or yesterday'}</p>
      <div class="goal-pick">
        <p class="field-label">Goal</p>
        <div class="chip-wrap" role="radiogroup" aria-label="Fasting goal">
          ${GOAL_PRESETS.map(
            (h) => html`<button role="radio" aria-checked=${goal === h} class=${cls('chip', goal === h && 'is-on')} onClick=${() => setGoal(h)}>${h} h</button>`
          )}
          <span class="chip-input">
            <${NumInput} value=${customGoal || (GOAL_PRESETS.includes(goal) ? '' : String(goal))} placeholder="Other"
              onValue=${(val) => { setCustomGoal(val); const n = parseNum(val); if (n > 0 && n <= 240) setGoal(n); }} unit="h" label="Custom goal in hours" />
          </span>
        </div>
      </div>
      <div class="btn-row">
        <button class="btn primary grow" onClick=${start}>Start ${goal} h fast</button>
        <button class="btn ghost" onClick=${() => openStartEarlier(data.lastFoodAt || Date.now() - HOUR, goal)}>Started earlier</button>
      </div>
      ${last ? html`<p class="muted small">Last fast: ${formatDuration(last.end - last.start)}, ended ${formatWhen(last.end)}</p>` : null}
    </section>`;
  }

  return html`<div class="screen fasting">
    <header class="screen-head"><h1>Fasting</h1></header>
    ${body}
    <p class="caveat muted small pad-x">Stage timings are rough estimates that vary from person to person. Not medical advice.</p>

    <section class="stats-row" aria-label="Fasting stats">
      <div class="stat"><span class="stat-val">${s.avg != null ? html`${fmt(s.avg, 1)}<small> h</small>` : '–'}</span><span class="stat-label">Average, last 10</span></div>
      <div class="stat"><span class="stat-val">${s.longest ? html`${fmt(s.longest, 1)}<small> h</small>` : '–'}</span><span class="stat-label">Longest</span></div>
      <div class="stat"><span class="stat-val">${s.streak}</span><span class="stat-label">Day streak</span></div>
      <div class="stat"><span class="stat-val">${s.met30}</span><span class="stat-label">Goals met, 30 days</span></div>
    </section>

    ${data.done.length
      ? html`<section class="card pad">
          <h2 class="chart-title">Longest fast each day, last 14 days</h2>
          <${BarChart} dates=${dates} values=${chartVals} target=${goal} targetLabel="Goal" unit="h" dp=${1} name="Fasted" color="var(--fast)" />
          <${TableView} dates=${dates} columns=${[{ name: 'Hours', values: chartVals, dp: 1 }]} />
        </section>`
      : null}

    <section class="group">
      <div class="group-head"><h2>History</h2></div>
      ${data.done.length
        ? data.done.slice(0, 30).map((f) => {
            const h = (f.end - f.start) / HOUR;
            const met = h >= f.goalHours;
            return html`<button key=${f.id} class="entry" onClick=${() => openFastEditor(f)}>
              <span class="entry-main">
                <span class="entry-name">${formatDuration(f.end - f.start)} ${met ? html`<span class="mark is-met" title="Goal met"><${Icon} name="check" size=${14} /><span class="sr-only">goal met</span></span>` : null}</span>
                <span class="entry-amt muted small">${formatDateTime(f.start)} to ${formatTime(f.end)}, goal ${f.goalHours} h</span>
              </span>
              <${Icon} name="right" size=${18} />
            </button>`;
          })
        : html`<${Empty} title="No finished fasts yet">Your completed fasts and streaks show up here.</${Empty}>`}
    </section>

    <section class="card pad">
      <${Toggle} label="Notify me when I reach my goal" hint="Works while the app is open or running in the background on this device."
        checked=${ctx.profile.notifyFast} onChange=${notify} />
    </section>
  </div>`;
}
