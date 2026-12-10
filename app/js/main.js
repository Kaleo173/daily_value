// App shell: routing, tab bar, startup, offline/updates and fasting notifications.
import { html, render, useState, useEffect } from './vendor/preact-htm.js';
import * as db from './db.js';
import { refreshCtx, useCtx, getCtx } from './store.js';
import { SheetHost, ToastHost, Icon, toast, closeAllSheets } from './ui.js';
import { todayISO, isValidISODate, HOUR, cls } from './util.js';
import { DiaryView } from './views/diary.js';
import { FastingView } from './views/fasting.js';
import { TrendsView } from './views/trends.js';
import { MoreView, ProfileView, TargetsView, SettingsView, AboutView, WelcomeView } from './views/more.js';
import { BiometricsView } from './views/biometrics.js';
import { MyFoodsView } from './views/myfoods.js';
import { loadUsda } from './foods.js';

function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  return { name: parts[0] || 'diary', arg: parts[1] || null };
}

function useRoute() {
  const [route, setRoute] = useState(parseRoute);
  useEffect(() => {
    const on = () => {
      setRoute(parseRoute());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

const TABS = [
  { name: 'diary', label: 'Diary', icon: 'diary', href: '#/diary' },
  { name: 'fasting', label: 'Fasting', icon: 'fast', href: '#/fasting' },
  { name: 'trends', label: 'Trends', icon: 'trends', href: '#/trends' },
  { name: 'more', label: 'More', icon: 'menu', href: '#/more' },
];

function Screen({ route }) {
  switch (route.name) {
    case 'diary':
      return html`<${DiaryView} date=${isValidISODate(route.arg) ? route.arg : todayISO()} />`;
    case 'fasting':
      return html`<${FastingView} />`;
    case 'trends':
      return html`<${TrendsView} />`;
    case 'welcome':
      return html`<${WelcomeView} />`;
    case 'more':
      switch (route.arg) {
        case 'profile':
          return html`<${ProfileView} />`;
        case 'targets':
          return html`<${TargetsView} />`;
        case 'biometrics':
          return html`<${BiometricsView} />`;
        case 'foods':
          return html`<${MyFoodsView} />`;
        case 'settings':
          return html`<${SettingsView} />`;
        case 'about':
          return html`<${AboutView} />`;
        default:
          return html`<${MoreView} />`;
      }
    default:
      return html`<${DiaryView} date=${todayISO()} />`;
  }
}

function App() {
  const ctx = useCtx();
  const route = useRoute();
  if (!ctx) return null;
  const showTabs = route.name !== 'welcome';
  return html`
    <a class="skip-link" href="#main">Skip to content</a>
    <main id="main" class=${cls('app-main', showTabs && 'has-tabs')} key=${route.name + (route.arg || '')}>
      <${Screen} route=${route} />
    </main>
    ${showTabs
      ? html`<nav class="tabbar" aria-label="Sections">
          ${TABS.map(
            (t) => html`<a href=${t.href} class=${cls('tab-link', route.name === t.name && 'is-on')} aria-current=${route.name === t.name ? 'page' : undefined}
                onClick=${() => closeAllSheets()}>
              <${Icon} name=${t.icon} /><span>${t.label}</span>
            </a>`
          )}
        </nav>`
      : null}
    <${SheetHost} />
    <${ToastHost} />
  `;
}

// ---- fasting goal notification -------------------------------------------------------
async function checkFastGoal() {
  const ctx = getCtx();
  if (!ctx?.profile.notifyFast || !('Notification' in window) || Notification.permission !== 'granted') return;
  const fast = await db.activeFast();
  if (!fast || fast.notified) return;
  if (Date.now() - fast.start < fast.goalHours * HOUR) return;
  const reg = await navigator.serviceWorker?.getRegistration();
  const title = `${fast.goalHours} h fast complete`;
  const body = 'You reached your fasting goal. Open the app to end your fast.';
  if (reg) await reg.showNotification(title, { body, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', tag: 'fast-goal', data: { url: '#/fasting' } });
  else new Notification(title, { body });
  await db.put('fasts', { ...fast, notified: true });
}

// ---- service worker ---------------------------------------------------------------------
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const offerUpdate = (worker) =>
      toast('A new version is ready.', {
        duration: 15000,
        action: { label: 'Reload', fn: () => worker.postMessage('skip-waiting') },
      });
    if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(w);
      });
    });
    setInterval(() => reg.update().catch(() => {}), 6 * HOUR);
  });
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });
}

// ---- boot -------------------------------------------------------------------------------
async function boot() {
  const root = document.getElementById('app');
  try {
    const ctx = await refreshCtx();
    if (!ctx.profile.setupDone && !location.hash.startsWith('#/welcome')) location.hash = '#/welcome';
    render(html`<${App} />`, root);
  } catch (e) {
    console.error(e);
    root.innerHTML = '';
    const p = document.createElement('p');
    p.className = 'boot-error';
    p.textContent = `Daily Value couldn't open its storage: ${e.message}. Private browsing can block storage; try a normal tab.`;
    root.appendChild(p);
    return;
  }
  registerSW();
  // Warm the food database in the background so the first search is instant.
  setTimeout(() => loadUsda().catch(() => {}), 1500);
  // Ask the browser not to evict our data (granted automatically for installed apps in Chrome).
  navigator.storage?.persist?.().catch(() => {});
  checkFastGoal();
  setInterval(checkFastGoal, 30000);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && checkFastGoal());
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => refreshCtx());
}

boot();
