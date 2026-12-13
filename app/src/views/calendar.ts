import type { DateData, EventData, Owner, Rec } from '../../../shared/types';
import { addDays, eventSpan, eventTimeLabel, fmtDayLong, fmtDayShort, fmtMonth, monthGrid, occursOn, parseYmd, startOfWeek, today, weekdayShort, ymd } from '../dates';
import { h, mount } from '../dom';
import { all, setFilter, state, type Filter } from '../store';
import { icon, ownerColor, ownerPill } from '../ui';
import { openEventEditor } from './eventEditor';
import { openDateEditor } from './specials';

type Mode = 'month' | 'week' | 'list';
export interface View { el: HTMLElement; update(): void }

const FILTERS: Array<{ value: Filter; label: string; cls: string }> = [
  { value: 'all', label: 'Tous', cls: '' }, { value: 'paul', label: 'Paul', cls: 'paul' },
  { value: 'diane', label: 'Diane', cls: 'diane' }, { value: 'shared', label: 'Nous deux', cls: 'shared' },
];

const visible = (o: Owner) => state.filter === 'all' || state.filter === o;

function eventsOn(day: string): Array<Rec<'event'>> {
  return all('event')
    .filter((r) => visible(r.data.owner) && occursOn(r.data, day))
    .sort((a, b) => Number(b.data.allDay) - Number(a.data.allDay) || a.data.start.localeCompare(b.data.start));
}

/** Anniversaires (chaque année) et comptes à rebours tombant ce jour-là. */
export function specialsOn(day: string): Array<Rec<'date'>> {
  const [, m, d] = day.split('-');
  const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return all('date').filter((r) => {
    if (!visible(r.data.who)) return false;
    if (r.data.kind === 'countdown') return r.data.date === day;
    const [, bm, bd] = r.data.date.split('-');
    if (bm === m && bd === d) return true;
    return bm === '02' && bd === '29' && m === '02' && d === '28' && !leap(Number(day.slice(0, 4)));
  });
}

export function eventCard(r: Rec<'event'>, day?: string): HTMLElement {
  const e: EventData = r.data;
  return h('button', { class: 'card', type: 'button', onClick: () => openEventEditor({ id: r.id }) },
    h('span', { class: 'bar', style: { '--c': ownerColor(e.owner) } }),
    h('span', { class: 'grow' },
      h('span', { class: 'title' }, e.title), h('br'),
      h('span', { class: 'sub' }, [eventTimeLabel(e, day), e.place].filter(Boolean).join(' · '))),
    ownerPill(e.owner));
}

function specialCard(r: Rec<'date'>): HTMLElement {
  const d: DateData = r.data;
  return h('button', { class: 'card', type: 'button', onClick: () => openDateEditor(r.id) },
    h('span', { class: 'bar', style: { '--c': ownerColor(d.who) } }),
    h('span', { class: 'grow' }, h('span', { class: 'title' }, `${d.kind === 'birthday' ? '🎂' : '⏳'} ${d.title}`), h('br'),
      h('span', { class: 'sub' }, d.kind === 'birthday' ? 'Anniversaire' : 'Date importante')),
    ownerPill(d.who));
}

/** Jour affiché dans l'agenda : le bouton + du bas y crée les événements. */
let agendaDay = ymd(new Date());
export const getAgendaDay = () => agendaDay;

export function createCalendar(): View {
  let mode: Mode = 'month';
  let cursor = today();
  let selected = ymd(today());
  agendaDay = selected;

  const el = h('div');

  const shift = (dir: number) => {
    cursor = mode === 'week' ? addDays(cursor, 7 * dir) : new Date(cursor.getFullYear(), cursor.getMonth() + dir, 1);
    if (mode === 'month') selected = ymd(cursor.getMonth() === new Date().getMonth() && cursor.getFullYear() === new Date().getFullYear() ? today() : cursor);
    agendaDay = selected;
    render();
  };
  const goToday = () => { cursor = today(); selected = ymd(cursor); agendaDay = selected; render(); };

  function header(): HTMLElement {
    const title = mode === 'week'
      ? `${fmtDayShort(startOfWeek(cursor))} – ${fmtDayShort(addDays(startOfWeek(cursor), 6))}`
      : mode === 'list' ? 'À venir' : fmtMonth(cursor);
    return h('div', {},
      h('div', { class: 'cal-head' },
        h('button', { class: 'cal-title', type: 'button', onClick: goToday, 'aria-label': `${title}, revenir à aujourd’hui` }, title),
        mode !== 'list' && h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Précédent', onClick: () => shift(-1) }, icon('left')),
        mode !== 'list' && h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Suivant', onClick: () => shift(1) }, icon('right'))),
      h('div', { class: 'toolbar' },
        h('div', { class: 'seg', role: 'tablist' }, ...([['month', 'Mois'], ['week', 'Semaine'], ['list', 'Agenda']] as const).map(([m, label]) =>
          h('button', { type: 'button', role: 'tab', 'aria-selected': String(mode === m), onClick: () => { mode = m; render(); } }, label))),
        h('div', { class: 'chips' }, ...FILTERS.map((f) =>
          h('button', { type: 'button', class: `chip ${f.cls}`, 'aria-pressed': String(state.filter === f.value), onClick: () => setFilter(f.value) }, f.label)))));
  }

  function monthView(): HTMLElement {
    const grid = h('div', { class: 'month', role: 'grid', 'aria-label': fmtMonth(cursor) });
    for (let i = 0; i < 7; i++) grid.append(h('div', { class: 'dow', role: 'columnheader' }, weekdayShort(addDays(startOfWeek(today()), i))));
    const todayStr = ymd(today());
    for (const d of monthGrid(cursor.getFullYear(), cursor.getMonth())) {
      const key = ymd(d);
      const evs = eventsOn(key);
      const sp = specialsOn(key);
      const owners = [...new Set(evs.map((r) => r.data.owner))].slice(0, 3);
      grid.append(h('button', {
        type: 'button', role: 'gridcell',
        class: `day${d.getMonth() !== cursor.getMonth() ? ' out' : ''}${key === todayStr ? ' today' : ''}${key === selected ? ' selected' : ''}`,
        'aria-label': `${fmtDayLong(d)}${evs.length ? `, ${evs.length} événement${evs.length > 1 ? 's' : ''}` : ''}`,
        'aria-pressed': String(key === selected),
        onClick: () => { selected = key; agendaDay = key; render(); },
      }, h('span', { class: 'num' }, d.getDate()),
      h('span', { class: 'dots' }, owners.map((o) => h('i', { class: 'dot', style: { '--c': ownerColor(o) } })), sp.length ? h('i', { class: 'dot birthday' }, '🎈') : null)));
    }
    const sel = parseYmd(selected);
    const evs = eventsOn(selected);
    const sp = specialsOn(selected);
    const panel = h('section', { class: 'day-panel', 'aria-live': 'polite' },
      h('div', { class: 'spread' }, h('h2', {}, fmtDayLong(sel)),
        h('button', { class: 'chip', type: 'button', onClick: () => openEventEditor({ day: selected }) }, '+ Ajouter')),
      sp.map(specialCard), evs.map((r) => eventCard(r, selected)),
      !evs.length && !sp.length && h('p', { class: 'muted' }, 'Rien de prévu ce jour-là.'));
    return h('div', {}, grid, panel);
  }

  function weekView(): HTMLElement {
    const start = startOfWeek(cursor);
    const todayStr = ymd(today());
    return h('div', { class: 'stack' }, ...Array.from({ length: 7 }, (_, i) => {
      const d = addDays(start, i), key = ymd(d);
      const evs = eventsOn(key), sp = specialsOn(key);
      return h('section', { class: 'stack' },
        h('div', { class: 'spread' },
          h('h2', { class: 'group-title cap', style: key === todayStr ? { color: 'var(--accent)' } : {} }, fmtDayLong(d)),
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Ajouter le ${fmtDayLong(d)}`, onClick: () => openEventEditor({ day: key }) }, '+')),
        sp.map(specialCard), evs.map((r) => eventCard(r, key)),
        !evs.length && !sp.length && h('p', { class: 'muted' }, '—'));
    }));
  }

  function listView(): HTMLElement {
    const todayStr = ymd(today());
    const groups = new Map<string, Array<Rec<'event'>>>();
    for (const r of all('event').filter((x) => visible(x.data.owner) && eventSpan(x.data).last >= todayStr)
      .sort((a, b) => a.data.start.localeCompare(b.data.start))) {
      const key = eventSpan(r.data).first < todayStr ? todayStr : eventSpan(r.data).first;
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    if (!groups.size) {
      return h('div', { class: 'empty' }, h('div', { class: 'big' }, '🗓️'), h('b', {}, 'Rien à venir'),
        h('span', {}, 'Ajoutez un rendez-vous avec le bouton +.'));
    }
    return h('div', {}, ...[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([day, recs]) => {
      const d = parseYmd(day);
      const diff = Math.round((d.getTime() - today().getTime()) / 86_400_000);
      const label = diff === 0 ? "Aujourd'hui" : diff === 1 ? 'Demain' : fmtDayLong(d);
      return h('section', {}, h('h2', { class: 'group-title cap' }, label), h('div', { class: 'stack' }, recs.map((r) => eventCard(r, day))));
    }));
  }

  function render() {
    mount(el, header(), mode === 'month' ? monthView() : mode === 'week' ? weekView() : listView());
  }
  render();
  return { el, update: render };
}

