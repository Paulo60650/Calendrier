import './style.css';
import { h, mount, toast } from './dom';
import { checkSession, loadLocal, onChange, start, state } from './store';
import { icon } from './ui';
import { createCalendar, type View } from './views/calendar';
import { getAgendaDay } from './views/calendar';
import { openEventEditor } from './views/eventEditor';
import { createLists, openListEditor } from './views/lists';
import { completeLogin, loginView } from './views/login';
import { createSettings } from './views/settings';
import { createSpecials, openDateEditor } from './views/specials';

type Tab = 'agenda' | 'lists' | 'dates' | 'settings';
const TABS: Array<{ id: Tab; label: string; icon: string }> = [
  { id: 'agenda', label: 'Agenda', icon: 'calendar' }, { id: 'lists', label: 'Listes', icon: 'list' },
  { id: 'dates', label: 'Dates', icon: 'gift' }, { id: 'settings', label: 'Réglages', icon: 'cog' },
];

const root = document.getElementById('app')!;
let tab: Tab = 'agenda';
let views: Record<Tab, View> | null = null;
let shell: { screen: HTMLElement; tabbar: HTMLElement; fab: HTMLElement; banner: HTMLElement } | null = null;
let mode: 'boot' | 'login' | 'app' = 'boot';

function buildShell() {
  views = { agenda: createCalendar(), lists: createLists(), dates: createSpecials(), settings: createSettings() };
  const screen = h('div', { class: 'screen', id: 'screen' });
  const tabbar = h('nav', { class: 'tabbar', 'aria-label': 'Navigation' });
  const fab = h('button', { class: 'fab', type: 'button', 'aria-label': 'Ajouter', onClick: () => {
    if (tab === 'agenda') openEventEditor({ day: getAgendaDay() }); else if (tab === 'lists') openListEditor(); else if (tab === 'dates') openDateEditor();
  } }, '+');
  const banner = h('div', { class: 'status', role: 'status', hidden: true }, 'Hors ligne : vos modifications sont gardées sur cet appareil');
  shell = { screen, tabbar, fab, banner };
  mount(root, banner, screen, fab, tabbar);
}

function paintShell() {
  if (!shell || !views) return;
  const { screen, tabbar, fab, banner } = shell;
  mount(tabbar, TABS.map((t) => h('button', { class: 'tab', type: 'button', 'aria-current': tab === t.id ? 'page' : null,
    onClick: () => { tab = t.id; views![t.id].update(); paintShell(); screen.scrollTo(0, 0); } }, icon(t.icon), t.label)));
  mount(screen, views[tab].el);
  fab.hidden = tab === 'settings';
  banner.hidden = state.status !== 'offline';
}

function render() {
  if (!state.me) {
    if (!state.authChecked) { mode = 'boot'; mount(root); return; }
    mode = 'login'; shell = null; views = null;
    mount(root, loginView());
    return;
  }
  if (mode !== 'app' || !shell) { mode = 'app'; buildShell(); paintShell(); return; }
  views![tab].update();
  shell.banner.hidden = state.status !== 'offline';
}

async function boot() {
  onChange(render);
  if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => {});
  await loadLocal();
  const token = location.pathname === '/login' ? new URLSearchParams(location.search).get('token') : null;
  if (token) {
    const ok = await completeLogin(token);
    if (!ok) { await checkSession(); toast('Lien invalide ou expiré : demandez-en un nouveau.', true); }
  } else {
    await checkSession();
  }
  start();
  render();
}

void boot();
