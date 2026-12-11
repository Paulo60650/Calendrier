import type { EventData, Owner } from '../../../shared/types';
import { hm, ymd } from '../dates';
import { h, toast } from '../dom';
import { buildIcs, downloadIcs } from '../ics';
import { get, newId, remove, save, state } from '../store';
import { chipGroup, confirmSheet, sheet } from '../ui';

const REMINDERS = [
  { value: 0, label: "À l'heure" }, { value: 15, label: '15 min' }, { value: 60, label: '1 h' },
  { value: 1440, label: '1 jour' }, { value: 2880, label: '2 jours' },
];
const OWNERS: Array<{ value: Owner; label: string; cls: string }> = [
  { value: 'paul', label: 'Paul', cls: 'paul' }, { value: 'diane', label: 'Diane', cls: 'diane' }, { value: 'shared', label: 'Nous deux', cls: 'shared' },
];

const local = (day: string, time: string) => new Date(`${day}T${time}`);

export function openEventEditor(opts: { id?: string; day?: string } = {}): void {
  const existing = opts.id ? get<'event'>(opts.id) : undefined;
  const e = existing?.data;
  const now = new Date();
  const baseDay = opts.day ?? ymd(now);

  // Valeurs initiales
  let startDay = baseDay, endDay = baseDay, startTime = '09:00', endTime = '10:00';
  if (e && !e.allDay) {
    const s = new Date(e.start), en = new Date(e.end);
    startDay = ymd(s); startTime = hm(s); endDay = ymd(en); endTime = hm(en);
  } else if (e) {
    startDay = e.start; endDay = e.end;
  } else if (baseDay === ymd(now)) {
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1);
    startTime = hm(next); endTime = hm(new Date(next.getTime() + 3600_000));
    if (ymd(next) !== baseDay) { startTime = '23:00'; endTime = '23:59'; }
  }

  const owner = new Set<Owner>([e?.owner ?? state.me ?? 'shared']);
  const remind = new Set<number>(e ? e.remind : [60]);
  let remindTouched = !!e;

  const title = h('input', { type: 'text', id: 'ev-title', maxlength: 200, required: true, placeholder: 'Ex. : dîner chez les voisins', value: e?.title ?? '' });
  const allDay = h('input', { type: 'checkbox', id: 'ev-allday', checked: e?.allDay ?? false });
  const sDay = h('input', { type: 'date', id: 'ev-sday', value: startDay, required: true });
  const sTime = h('input', { type: 'time', id: 'ev-stime', value: startTime });
  const eDay = h('input', { type: 'date', id: 'ev-eday', value: endDay, required: true });
  const eTime = h('input', { type: 'time', id: 'ev-etime', value: endTime });
  const place = h('input', { type: 'text', id: 'ev-place', maxlength: 200, placeholder: 'Adresse, salle…', value: e?.place ?? '' });
  const notes = h('textarea', { id: 'ev-notes', maxlength: 2000, placeholder: 'Détails…' });
  notes.value = e?.notes ?? '';
  const error = h('p', { class: 'error', role: 'alert' });

  const timeFields = [sTime, eTime];
  const syncAllDay = () => {
    timeFields.forEach((f) => { f.hidden = allDay.checked; f.disabled = allDay.checked; });
    if (!remindTouched) { remind.clear(); remind.add(allDay.checked ? 1440 : 60); remindChips.replaceWith((remindChips = makeRemind())); }
  };
  const makeRemind = () => chipGroup(REMINDERS, remind, true, () => { remindTouched = true; });
  let remindChips = makeRemind();

  // Décaler la fin quand le début change, pour garder la durée.
  let duration = (local(endDay, endTime).getTime() - local(startDay, startTime).getTime()) || 3600_000;
  const onStartChange = () => {
    if (allDay.checked) { if (eDay.value < sDay.value) eDay.value = sDay.value; return; }
    const start = local(sDay.value, sTime.value || '00:00');
    if (Number.isNaN(start.getTime())) return;
    const end = new Date(start.getTime() + duration);
    eDay.value = ymd(end); eTime.value = hm(end);
  };
  const onEndChange = () => {
    const s = local(sDay.value, sTime.value || '00:00'), en = local(eDay.value, eTime.value || '00:00');
    if (!Number.isNaN(s.getTime()) && !Number.isNaN(en.getTime())) duration = Math.max(0, en.getTime() - s.getTime());
  };
  sDay.addEventListener('change', onStartChange); sTime.addEventListener('change', onStartChange);
  eDay.addEventListener('change', onEndChange); eTime.addEventListener('change', onEndChange);
  allDay.addEventListener('change', syncAllDay);

  const body = h('form', { id: 'ev-form', novalidate: true, class: 'stack', onSubmit: (ev: Event) => { ev.preventDefault(); submit(); } },
    h('label', { class: 'field', for: 'ev-title' }, h('span', {}, 'Titre'), title),
    h('div', { class: 'field' }, h('span', {}, 'Pour'), chipGroup(OWNERS, owner, false, () => {})),
    h('label', { class: 'switch' }, 'Toute la journée', allDay),
    h('div', { class: 'two' },
      h('label', { class: 'field', for: 'ev-sday' }, h('span', {}, 'Début'), sDay),
      h('label', { class: 'field', for: 'ev-stime' }, h('span', {}, 'Heure'), sTime)),
    h('div', { class: 'two' },
      h('label', { class: 'field', for: 'ev-eday' }, h('span', {}, 'Fin'), eDay),
      h('label', { class: 'field', for: 'ev-etime' }, h('span', {}, 'Heure'), eTime)),
    h('label', { class: 'field', for: 'ev-place' }, h('span', {}, 'Lieu'), place),
    h('label', { class: 'field', for: 'ev-notes' }, h('span', {}, 'Notes'), notes),
    h('div', { class: 'field' }, h('span', {}, 'Me prévenir'), remindChips),
    error);

  const dlg = sheet(existing ? "Modifier l'événement" : 'Nouvel événement', body, h('div', { class: 'sheet-foot' },
    h('button', { class: 'btn', type: 'submit', form: 'ev-form' }, 'Enregistrer'),
    existing && h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Exporter vers mon agenda (.ics)', title: 'Exporter (.ics)',
      onClick: () => downloadIcs('evenement.ics', buildIcs([{ id: existing.id, data: existing.data }])) }, '⤓'),
    existing && h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Supprimer', title: 'Supprimer', onClick: () => {
      confirmSheet('Supprimer ?', `« ${existing.data.title} » sera supprimé pour vous deux.`, 'Supprimer', () => { void remove('event', existing.id); dlg.close(); toast('Événement supprimé'); });
    } }, '🗑')));
  syncAllDay();
  if (!existing) title.focus();

  function submit() {
    const t = title.value.trim();
    const isAll = allDay.checked;
    let start: string, end: string;
    if (isAll) {
      start = sDay.value; end = eDay.value;
    } else {
      const s = local(sDay.value, sTime.value || '00:00'), en = local(eDay.value, eTime.value || '00:00');
      if (Number.isNaN(s.getTime()) || Number.isNaN(en.getTime())) { error.textContent = 'Date ou heure invalide.'; return; }
      start = s.toISOString(); end = en.toISOString();
    }
    if (!t) { error.textContent = 'Donnez un titre à l’événement.'; title.focus(); return; }
    if (!sDay.value || !eDay.value) { error.textContent = 'Choisissez les dates.'; return; }
    if (end < start) { error.textContent = 'La fin doit être après le début.'; return; }
    const data: EventData = {
      title: t, owner: [...owner][0] ?? 'shared', allDay: isAll, start, end,
      place: place.value.trim(), notes: notes.value.trim(), remind: [...remind].sort((a, b) => a - b),
    };
    void save('event', existing?.id ?? newId(), data);
    dlg.close();
    toast(existing ? 'Modifications enregistrées' : 'Événement ajouté');
  }
}

