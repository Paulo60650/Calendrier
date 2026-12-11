import type { DateData, Owner, Rec } from '../../../shared/types';
import { ageOn, daysBetween, fmtDayLong, nextOccurrence, today, ymd } from '../dates';
import { h, mount, toast } from '../dom';
import { all, get, newId, remove, save, state } from '../store';
import { chipGroup, confirmSheet, ownerColor, sheet } from '../ui';
import type { View } from './calendar';

const UNKNOWN_YEAR = '0004';
const OWNERS: Array<{ value: Owner; label: string; cls: string }> = [
  { value: 'paul', label: 'Paul', cls: 'paul' }, { value: 'diane', label: 'Diane', cls: 'diane' }, { value: 'shared', label: 'Nous deux', cls: 'shared' },
];
const REMIND = [{ value: 0, label: 'Le jour même' }, { value: 1, label: '1 jour avant' }, { value: 7, label: '1 semaine avant' }, { value: 30, label: '1 mois avant' }];

export function openDateEditor(id?: string): void {
  const existing = id ? get<'date'>(id) : undefined;
  const d = existing?.data;
  const kind = new Set<DateData['kind']>([d?.kind ?? 'birthday']);
  const who = new Set<Owner>([d?.who ?? 'shared']);
  const remind = new Set<number>(d?.remindDays ?? [0, 7]);
  const unknownYear = !!d && d.date.startsWith(UNKNOWN_YEAR);

  const title = h('input', { type: 'text', id: 'dt-title', maxlength: 200, placeholder: 'Ex. : anniversaire de Mamie', value: d?.title ?? '' });
  const initial = d ? (unknownYear ? `${new Date().getFullYear()}${d.date.slice(4)}` : d.date) : ymd(today());
  const date = h('input', { type: 'date', id: 'dt-date', value: initial, required: true });
  const noYear = h('input', { type: 'checkbox', id: 'dt-noyear', checked: unknownYear });
  const noYearRow = h('label', { class: 'switch' }, "Je ne connais pas l'année", noYear);
  const error = h('p', { class: 'error', role: 'alert' });
  const syncKind = () => { noYearRow.hidden = !kind.has('birthday'); };

  const submit = () => {
    const t = title.value.trim();
    if (!t) { error.textContent = 'Donnez un titre.'; title.focus(); return; }
    if (!date.value) { error.textContent = 'Choisissez une date.'; return; }
    const k = [...kind][0]!;
    const value = k === 'birthday' && noYear.checked ? `${UNKNOWN_YEAR}${date.value.slice(4)}` : date.value;
    void save('date', existing?.id ?? newId(), { title: t, kind: k, date: value, who: [...who][0] ?? 'shared', remindDays: [...remind].sort((a, b) => a - b) });
    dlg.close();
    toast('Enregistré');
  };

  const body = h('form', { id: 'dt-form', class: 'stack', onSubmit: (e: Event) => { e.preventDefault(); submit(); } },
    h('div', { class: 'field' }, h('span', {}, 'Type'), chipGroup([{ value: 'birthday' as const, label: '🎂 Anniversaire' }, { value: 'countdown' as const, label: '⏳ Compte à rebours' }], kind, false, syncKind)),
    h('label', { class: 'field', for: 'dt-title' }, h('span', {}, 'Titre'), title),
    h('label', { class: 'field', for: 'dt-date' }, h('span', {}, 'Date'), date), noYearRow,
    h('div', { class: 'field' }, h('span', {}, 'Concerne'), chipGroup(OWNERS, who, false, () => {})),
    h('div', { class: 'field' }, h('span', {}, 'Me prévenir à 09:00'), chipGroup(REMIND, remind, true, () => {})),
    error);

  const dlg = sheet(existing ? 'Modifier' : 'Nouvelle date', body, h('div', { class: 'sheet-foot' },
    h('button', { class: 'btn', type: 'submit', form: 'dt-form' }, 'Enregistrer'),
    existing && h('button', { class: 'btn danger', type: 'button', onClick: () => confirmSheet('Supprimer ?', `« ${existing.data.title} » sera supprimé pour vous deux.`, 'Supprimer', () => { void remove('date', existing.id); dlg.close(); }) }, 'Supprimer')));
  syncKind();
}

export function createSpecials(): View {
  const el = h('div');

  function card(r: Rec<'date'>): HTMLElement {
    const dd = r.data;
    const next = nextOccurrence(dd);
    const diff = daysBetween(today(), next);
    const age = ageOn(dd, next);
    const past = diff < 0;
    return h('button', { class: 'date-card', type: 'button', onClick: () => openDateEditor(r.id), style: { '--c': ownerColor(dd.who), opacity: past ? '.55' : '1' } },
      h('span', { class: 'when' }, diff === 0 ? h('b', {}, '🎉') : h('b', {}, Math.abs(diff)), h('small', {}, diff === 0 ? "Aujourd'hui" : past ? 'jours passés' : diff === 1 ? 'jour' : 'jours')),
      h('span', { class: 'grow' }, h('span', { class: 'title', style: { 'font-weight': '700' } }, dd.title), h('br'),
        h('span', { class: 'sub muted' }, [fmtDayLong(next), age ? `${age} ans` : ''].filter(Boolean).join(' · '))));
  }

  function render() {
    const rows = all('date').filter((r) => state.filter === 'all' || r.data.who === state.filter)
      .sort((a, b) => daysBetween(today(), nextOccurrence(a.data)) - daysBetween(today(), nextOccurrence(b.data)));
    const upcoming = rows.filter((r) => daysBetween(today(), nextOccurrence(r.data)) >= 0);
    const past = rows.filter((r) => daysBetween(today(), nextOccurrence(r.data)) < 0);
    const birthdays = upcoming.filter((r) => r.data.kind === 'birthday');
    const countdowns = upcoming.filter((r) => r.data.kind === 'countdown');
    mount(el, h('h1', { class: 'page-title', style: { 'margin-bottom': '14px' } }, 'Dates à retenir'),
      !rows.length && h('div', { class: 'empty' }, h('div', { class: 'big' }, '🎂'), h('b', {}, 'Aucune date pour le moment'),
        h('span', {}, 'Anniversaires, vacances, mariage… Ajoutez-les avec le bouton +.')),
      countdowns.length > 0 && h('section', {}, h('h2', { class: 'group-title' }, 'Compte à rebours'), h('div', { class: 'stack' }, countdowns.map(card))),
      birthdays.length > 0 && h('section', {}, h('h2', { class: 'group-title' }, 'Anniversaires'), h('div', { class: 'stack' }, birthdays.map(card))),
      past.length > 0 && h('section', {}, h('h2', { class: 'group-title' }, 'Passées'), h('div', { class: 'stack' }, past.map(card))));
  }
  render();
  return { el, update: render };
}
