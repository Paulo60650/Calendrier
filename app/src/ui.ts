import type { Owner } from '../../shared/types';
import { h } from './dom';

const SVG = 'http://www.w3.org/2000/svg';
const PATHS: Record<string, string> = {
  calendar: 'M7 2v3M17 2v3M3.5 9h17M5 4.5h14A1.5 1.5 0 0 1 20.5 6v13A1.5 1.5 0 0 1 19 20.5H5A1.5 1.5 0 0 1 3.5 19V6A1.5 1.5 0 0 1 5 4.5z',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  gift: 'M20 12v8H4v-8M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z',
  cog: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6L6 18',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
};

export function icon(name: keyof typeof PATHS | string): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', PATHS[name] ?? '');
  svg.append(path);
  return svg;
}

export const OWNER_NAME: Record<Owner, string> = { paul: 'Paul', diane: 'Diane', shared: 'Nous deux' };
export const ownerColor = (o: Owner) => `var(--${o})`;

export function ownerPill(o: Owner): HTMLElement {
  return h('span', { class: 'pill', style: { '--c': ownerColor(o) } }, OWNER_NAME[o]);
}

/** Feuille modale native (<dialog>) : focus piégé, Échap pour fermer. */
export function sheet(title: string, body: Node, footer: Node | null, onClose?: () => void): HTMLDialogElement {
  const dlg = h('dialog', { 'aria-label': title });
  const close = () => dlg.close();
  dlg.append(
    h('div', { class: 'sheet-head' },
      h('h2', {}, title),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Fermer', onClick: close }, icon('close'))),
    h('div', { class: 'sheet-body' }, body),
  );
  if (footer) dlg.append(footer);
  dlg.addEventListener('close', () => { dlg.remove(); onClose?.(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

export function chipGroup<T extends string | number>(
  options: Array<{ value: T; label: string; cls?: string }>,
  selected: Set<T>, multi: boolean, onChange: () => void,
): HTMLElement {
  const wrap = h('div', { class: 'chips', role: 'group' });
  const render = () => {
    wrap.replaceChildren(...options.map((o) => h('button', {
      type: 'button', class: `chip ${o.cls ?? ''}`, 'aria-pressed': String(selected.has(o.value)),
      onClick: () => {
        if (multi) { selected.has(o.value) ? selected.delete(o.value) : selected.add(o.value); }
        else { selected.clear(); selected.add(o.value); }
        render(); onChange();
      },
    }, o.label)));
  };
  render();
  return wrap;
}

export function confirmSheet(title: string, message: string, action: string, onYes: () => void): void {
  const dlg = sheet(title, h('p', {}, message), h('div', { class: 'sheet-foot' },
    h('button', { class: 'btn danger', type: 'button', onClick: () => { dlg.close(); onYes(); } }, action),
    h('button', { class: 'btn secondary', type: 'button', onClick: () => dlg.close() }, 'Annuler')));
}
