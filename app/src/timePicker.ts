import { pad } from './dates';
import { h } from './dom';

const ITEM = 40;
const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));

/** Une colonne : on la fait glisser verticalement, ou on tape le nombre au clavier. */
function column(max: number, label: string, onChange: () => void, onFull: () => void) {
  const list = h('div', { class: 'tp-list', 'aria-hidden': 'true' },
    Array.from({ length: max + 1 }, (_, i) => h('div', { class: 'tp-item' }, pad(i))));
  const input = h('input', { class: 'tp-input', type: 'text', inputmode: 'numeric', maxlength: 2, autocomplete: 'off', 'aria-label': label });
  const box = h('div', { class: 'tp-col' }, list, input);
  let value = 0;

  const show = () => { input.value = pad(value); };
  const set = (v: number, scroll: boolean) => {
    value = clamp(v, max); show();
    if (scroll) list.scrollTop = value * ITEM;
  };
  const commit = () => {
    const digits = input.value.replace(/\D/g, '');
    if (digits === '') { show(); return; }
    set(Number(digits), true); onChange();
  };

  list.addEventListener('scroll', () => {
    const v = clamp(Math.round(list.scrollTop / ITEM), max);
    if (v !== value && document.activeElement !== input) { value = v; show(); onChange(); }
  }, { passive: true });
  input.addEventListener('focus', () => input.select());
  input.addEventListener('input', () => {
    const digits = input.value.replace(/\D/g, '').slice(0, 2);
    input.value = digits;
    // « 7 » ne peut plus devenir une heure à deux chiffres valide : on valide tout de suite.
    if (digits.length === 2 || (digits.length === 1 && Number(digits) * 10 > max)) { commit(); input.select(); onFull(); }
  });
  input.addEventListener('blur', commit);
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      ev.preventDefault(); set(value + (ev.key === 'ArrowUp' ? -1 : 1), true); onChange(); input.select();
    } else if (ev.key === 'Enter') { commit(); }
  });
  // Le défilement ne peut se régler que lorsque la colonne est visible (la feuille s'ouvre après sa création).
  new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) list.scrollTop = value * ITEM; }).observe(box);

  return { box, input, get value() { return value; }, set value(v: number) { set(v, true); } };
}

export interface TimePicker { el: HTMLElement; value: string; hidden: boolean }

/** Sélecteur d'heure « HH:MM » : colonnes à faire glisser, ou saisie au clavier numérique. */
export function timePicker(initial: string, label: string, onChange: () => void): TimePicker {
  const minutes = column(59, `${label}, minutes`, onChange, () => {});
  const hours = column(23, `${label}, heures`, onChange, () => minutes.input.focus());
  const el = h('div', { class: 'tp', role: 'group', 'aria-label': label }, hours.box, h('span', { class: 'tp-sep', 'aria-hidden': 'true' }, ':'), minutes.box);
  const api: TimePicker = {
    el,
    get value() { return `${pad(hours.value)}:${pad(minutes.value)}`; },
    set value(v: string) { const [a, b] = v.split(':').map(Number); hours.value = a || 0; minutes.value = b || 0; },
    get hidden() { return el.hidden === true; },
    set hidden(v: boolean) { el.hidden = v; },
  };
  api.value = initial;
  return api;
}
