import type { ItemData, Rec } from '../../../shared/types';
import { h, mount, toast } from '../dom';
import { all, get, newId, remove, save, state } from '../store';
import { confirmSheet, icon, ownerColor, sheet } from '../ui';
import type { View } from './calendar';

const EMOJIS = ['🛒', '✅', '🎁', '🧳', '🍽️', '🏠', '📚', '✨'];

const itemsOf = (listId: string) => all('item').filter((i) => i.data.listId === listId);
const sortItems = (items: Array<Rec<'item'>>) => [
  ...items.filter((i) => !i.data.done).sort((a, b) => a.data.order - b.data.order),
  ...items.filter((i) => i.data.done).sort((a, b) => b.updatedAt - a.updatedAt),
];

export function openListEditor(id?: string): void {
  const existing = id ? get<'list'>(id) : undefined;
  let emoji = existing?.data.emoji || '🛒';
  const name = h('input', { type: 'text', id: 'list-name', maxlength: 60, placeholder: 'Ex. : courses de la semaine', value: existing?.data.name ?? '' });
  const picks = h('div', { class: 'chips', role: 'group', 'aria-label': 'Icône' });
  const drawPicks = () => picks.replaceChildren(...EMOJIS.map((e) => h('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(e === emoji), 'aria-label': e, onClick: () => { emoji = e; drawPicks(); },
  }, e)));
  drawPicks();
  const error = h('p', { class: 'error', role: 'alert' });
  const submit = () => {
    const n = name.value.trim();
    if (!n) { error.textContent = 'Donnez un nom à la liste.'; return; }
    void save('list', existing?.id ?? newId(), { name: n, emoji });
    dlg.close();
  };
  const dlg = sheet(existing ? 'Modifier la liste' : 'Nouvelle liste',
    h('form', { id: 'list-form', class: 'stack', onSubmit: (e: Event) => { e.preventDefault(); submit(); } },
      h('label', { class: 'field', for: 'list-name' }, h('span', {}, 'Nom'), name), picks, error),
    h('div', { class: 'sheet-foot' }, h('button', { class: 'btn', type: 'submit', form: 'list-form' }, 'Enregistrer')));
  name.focus();
}

export function createLists(): View {
  let openId: string | null = null;
  const el = h('div');
  let itemsBox: HTMLElement | null = null;

  function renderIndex() {
    itemsBox = null;
    const lists = all('list').sort((a, b) => a.updatedAt - b.updatedAt);
    mount(el,
      h('div', { class: 'spread', style: { 'margin-bottom': '14px' } }, h('h1', { class: 'page-title' }, 'Listes')),
      lists.length
        ? h('div', { class: 'list-grid' }, lists.map((l) => {
          const items = itemsOf(l.id);
          const done = items.filter((i) => i.data.done).length;
          return h('button', { class: 'list-card', type: 'button', onClick: () => { openId = l.id; render(); } },
            h('span', { class: 'emoji' }, l.data.emoji || '📝'),
            h('span', { class: 'name' }, l.data.name),
            h('span', { class: 'sub muted' }, items.length ? `${done}/${items.length} fait${done > 1 ? 's' : ''}` : 'Vide'),
            h('span', { class: 'progress' }, h('i', { style: { width: items.length ? `${(done / items.length) * 100}%` : '0%' } })));
        }))
        : h('div', { class: 'empty' }, h('div', { class: 'big' }, '🛒'), h('b', {}, 'Pas encore de liste'),
          h('span', {}, 'Courses, idées cadeaux, valise… Créez-en une avec le bouton +.')));
  }

  function renderDetail(list: Rec<'list'>) {
    const input = h('input', { type: 'text', id: 'new-item', maxlength: 200, placeholder: 'Ajouter un élément', autocomplete: 'off', enterkeyhint: 'done', 'aria-label': 'Nouvel élément' });
    const add = (e: Event) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      const data: ItemData = { listId: list.id, text, done: false, order: Date.now() };
      void save('item', newId(), data);
      input.value = '';
      input.focus();
    };
    itemsBox = h('div', { class: 'stack', style: { 'margin-top': '14px' } });
    mount(el,
      h('div', { class: 'row', style: { 'margin-bottom': '14px' } },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Retour aux listes', onClick: () => { openId = null; render(); } }, icon('left')),
        h('h1', { class: 'page-title grow' }, `${list.data.emoji || '📝'} ${list.data.name}`),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Renommer', onClick: () => openListEditor(list.id) }, '✎'),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Supprimer la liste', onClick: () => confirmSheet('Supprimer la liste ?',
          `« ${list.data.name} » et ses éléments seront supprimés pour vous deux.`, 'Supprimer', () => {
            for (const i of itemsOf(list.id)) void remove('item', i.id);
            void remove('list', list.id); openId = null; render(); toast('Liste supprimée');
          }) }, icon('trash'))),
      h('form', { class: 'add-row', onSubmit: add }, h('div', { class: 'grow' }, input), h('button', { class: 'btn', type: 'submit' }, 'Ajouter')),
      itemsBox);
    fillItems(list);
  }

  function fillItems(list: Rec<'list'>) {
    if (!itemsBox) return;
    const items = sortItems(itemsOf(list.id));
    const doneCount = items.filter((i) => i.data.done).length;
    mount(itemsBox,
      items.length ? items.map((i) => h('div', { class: `item${i.data.done ? ' done' : ''}` },
        h('input', { type: 'checkbox', 'aria-label': i.data.text, checked: i.data.done, onChange: (e: Event) =>
          void save('item', i.id, { ...i.data, done: (e.target as HTMLInputElement).checked, doneBy: state.me ?? undefined }) }),
        h('span', { class: 'text' }, i.data.text),
        i.data.done && i.data.doneBy && h('span', { class: 'by', title: `Fait par ${i.data.doneBy}`, style: { '--c': ownerColor(i.data.doneBy) } }),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Supprimer ${i.data.text}`, onClick: () => void remove('item', i.id) }, icon('close'))))
        : h('div', { class: 'empty' }, h('span', {}, 'Cette liste est vide.')),
      doneCount > 0 && h('button', { class: 'btn secondary', type: 'button', onClick: () => {
        for (const i of items.filter((x) => x.data.done)) void remove('item', i.id);
      } }, doneCount > 1 ? `Supprimer les ${doneCount} éléments cochés` : 'Supprimer l’élément coché'));
  }

  function render() {
    const list = openId ? get<'list'>(openId) : undefined;
    if (openId && (!list || list.deleted)) openId = null;
    if (openId && list) renderDetail(list); else renderIndex();
  }
  render();

  return {
    el,
    update() {
      const list = openId ? get<'list'>(openId) : undefined;
      if (openId && list && !list.deleted && itemsBox) { fillItems(list); return; } // garde la saisie en cours
      render();
    },
  };
}
