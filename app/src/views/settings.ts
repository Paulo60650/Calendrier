import { h, mount, toast } from '../dom';
import { buildIcs, downloadIcs } from '../ics';
import { disablePush, enablePush, pushState, type PushState } from '../push';
import { all, logout, state } from '../store';
import { confirmSheet, OWNER_NAME, ownerColor } from '../ui';
import type { View } from './calendar';

const MESSAGES: Record<PushState, string> = {
  unsupported: "Ce navigateur ne gère pas les notifications.",
  'needs-install': "Sur iPhone : touchez Partager puis « Sur l'écran d'accueil », ouvrez l'application depuis l'icône, puis revenez ici.",
  denied: 'Notifications bloquées : autorisez-les dans les réglages du navigateur.',
  off: 'Recevez vos rappels même application fermée.',
  on: 'Activées sur cet appareil.',
};

export function createSettings(): View {
  const el = h('div');
  let push: PushState = 'off';
  void pushState().then((s) => { push = s; render(); });

  async function toggle() {
    try {
      if (push === 'on') await disablePush(); else await enablePush();
      push = await pushState();
      toast(push === 'on' ? 'Notifications activées' : 'Notifications désactivées');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Impossible de modifier les notifications.', true);
    }
    render();
  }

  function render() {
    const me = state.me;
    const canToggle = push === 'on' || push === 'off';
    mount(el,
      h('h1', { class: 'page-title', style: { 'margin-bottom': '14px' } }, 'Réglages'),
      h('div', { class: 'settings-group' },
        h('div', { class: 'settings-row' },
          h('div', { class: 'row' }, me && h('span', { class: 'avatar', style: { '--c': ownerColor(me) } }, OWNER_NAME[me][0]),
            h('div', {}, h('b', {}, me ? OWNER_NAME[me] : '—'), h('div', { class: 'muted' }, 'Connecté sur cet appareil'))),
          h('span', { class: 'muted' }, state.status === 'offline' ? 'Hors ligne' : state.pending.size ? 'Envoi en cours…' : 'À jour')),
        h('div', { class: 'settings-row' },
          h('div', { class: 'grow' }, h('b', {}, 'Notifications'), h('div', { class: 'muted' }, MESSAGES[push])),
          canToggle && h('button', { class: push === 'on' ? 'btn secondary' : 'btn', type: 'button', onClick: () => void toggle() }, push === 'on' ? 'Désactiver' : 'Activer')),
        h('div', { class: 'settings-row' },
          h('div', { class: 'grow' }, h('b', {}, 'Exporter mon agenda'), h('div', { class: 'muted' }, 'Fichier .ics pour Google Agenda, Apple Calendrier…')),
          h('button', { class: 'btn secondary', type: 'button', onClick: () => {
            const events = all('event');
            if (!events.length) return toast('Aucun événement à exporter.');
            downloadIcs('calendrier-paul-diane.ics', buildIcs(events.map((r) => ({ id: r.id, data: r.data }))));
          } }, 'Exporter')),
        h('div', { class: 'settings-row' },
          h('div', { class: 'grow' }, h('b', {}, 'Se déconnecter'), h('div', { class: 'muted' }, 'Efface les données stockées sur cet appareil.')),
          h('button', { class: 'btn danger', type: 'button', onClick: () => confirmSheet('Se déconnecter ?',
            state.pending.size ? 'Des modifications ne sont pas encore envoyées : elles seraient perdues.' : 'Vous devrez redemander un lien pour revenir.', 'Se déconnecter', () => void logout()) }, 'Quitter'))));
  }
  render();
  return { el, update: render };
}
