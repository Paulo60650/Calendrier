import { pad } from './dates';
import { h } from './dom';
import { sheet } from './ui';

const ITEM = 40;
const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));

/** Une roulette : on la fait glisser, on touche un nombre voisin, ou on touche le nombre central pour le taper. */
function wheel(max: number, label: string, start: number, onFull: () => void) {
  const list = h('div', { class: 'tp-list', role: 'listbox', 'aria-label': label },
    Array.from({ length: max + 1 }, (_, i) => h('div', { class: 'tp-item', 'data-i': String(i) }, pad(i))));
  const input = h('input', { class: 'tp-input', type: 'text', inputmode: 'numeric', maxlength: 2, autocomplete: 'off', 'aria-label': `${label}, saisie` });
  const box = h('div', { class: 'tp-col' }, list, input);
  let value = clamp(start, max);
  let startTop = 0;

  const set = (v: number, smooth = false) => { value = clamp(v, max); list.scrollTo({ top: value * ITEM, behavior: smooth ? 'smooth' : 'auto' }); };
  const edit = () => { input.value = pad(value); input.classList.add('edit'); input.focus(); input.select(); };
  const done = () => {
    const digits = input.value.replace(/\D/g, '');
    if (digits !== '') set(Number(digits));
    input.classList.remove('edit');
  };

  list.addEventListener('scroll', () => { value = clamp(Math.round(list.scrollTop / ITEM), max); }, { passive: true });
  list.addEventListener('pointerdown', () => { startTop = list.scrollTop; });
  list.addEventListener('click', (ev) => {
    if (Math.abs(list.scrollTop - startTop) > 4) return;
    const item = (ev.target as HTMLElement).closest<HTMLElement>('.tp-item');
    if (!item) return;
    const i = Number(item.dataset.i);
    if (i === value) edit(); else set(i, true);
  });
  input.addEventListener('input', () => {
    const digits = input.value.replace(/\D/g, '').slice(0, 2);
    input.value = digits;
    // « 7 » ne peut plus devenir un nombre à deux chiffres valide : on valide tout de suite.
    if (digits.length === 2 || (digits.length === 1 && Number(digits) * 10 > max)) { done(); input.blur(); onFull(); }
  });
  input.addEventListener('blur', done);
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); input.blur(); }
    else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { ev.preventDefault(); set(value + (ev.key === 'ArrowUp' ? -1 : 1)); input.value = pad(value); input.select(); }
  });

  return { box, edit, get value() { return value; }, place: () => { list.scrollTop = value * ITEM; } };
}

export interface TimePicker { el: HTMLElement; value: string; hidden: boolean }

/** Sélecteur d'heure « HH:MM » : un bouton compact qui ouvre une roulette (glisser ou taper). */
export function timePicker(initial: string, label: string, onChange: () => void): TimePicker {
  let current = '00:00';
  const text = h('span', {}, current);
  const el = h('button', { class: 'tp-btn', type: 'button', 'aria-label': label, onClick: () => open() }, text);

  const api: TimePicker = {
    el,
    get value() { return current; },
    set value(v: string) {
      const [a, b] = v.split(':').map(Number);
      current = `${pad(clamp(a || 0, 23))}:${pad(clamp(b || 0, 59))}`;
      text.textContent = current;
    },
    get hidden() { return el.hidden === true; },
    set hidden(v: boolean) { el.hidden = v; },
  };

  function open() {
    const [a = 0, b = 0] = current.split(":").map(Number);
    const minutes = wheel(59, `${label}, minutes`, b, () => {});
    const hours = wheel(23, `${label}, heures`, a, () => minutes.edit());
    const wheels = h('div', { class: 'tp-wheels' }, h('div', { class: 'tp-band', 'aria-hidden': 'true' }), hours.box,
      h('span', { class: 'tp-sep', 'aria-hidden': 'true' }, ':'), minutes.box);
    const hint = h('p', { class: 'tp-hint' }, 'Glisse, ou touche le nombre central pour le taper.');
    const dlg = sheet(label, h('div', { class: 'tp' }, wheels, hint), h('div', { class: 'sheet-foot' },
      h('button', { class: 'btn', type: 'button', onClick: () => {
        (document.activeElement as HTMLElement | null)?.blur();
        api.value = `${pad(hours.value)}:${pad(minutes.value)}`; dlg.close(); onChange();
      } }, 'OK'),
      h('button', { class: 'btn secondary', type: 'button', onClick: () => dlg.close() }, 'Annuler')));
    dlg.classList.add('tp-sheet');
    hours.place(); minutes.place();
  }

  api.value = initial;
  return api;
}
