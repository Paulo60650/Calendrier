import { api } from '../api';
import { h } from '../dom';
import { loggedIn } from '../store';

export function loginView(): HTMLElement {
  const message = h('p', { class: 'muted', role: 'status' }, 'Entrez votre adresse : nous vous envoyons un lien de connexion, sans mot de passe.');
  const email = h('input', { type: 'email', id: 'email', name: 'email', autocomplete: 'email', required: true, placeholder: 'vous@exemple.fr', inputmode: 'email' });
  const button = h('button', { class: 'btn', type: 'submit' }, 'Recevoir mon lien');

  const form = h('form', { onSubmit: async (e: Event) => {
    e.preventDefault();
    button.disabled = true;
    try {
      await api.requestLink(email.value);
      message.textContent = 'Si cette adresse est autorisée, un lien vient de partir. Ouvrez-le depuis ce téléphone (valable 15 minutes).';
      message.classList.remove('error');
    } catch {
      message.textContent = 'Envoi impossible pour le moment. Vérifiez votre connexion et réessayez.';
      message.classList.add('error');
    } finally {
      button.disabled = false;
    }
  } }, h('label', { class: 'field', for: 'email' }, h('span', {}, 'Adresse e-mail'), email), button);

  return h('main', { class: 'login' },
    h('img', { class: 'logo', src: '/icon.svg', alt: '' }),
    h('h1', {}, 'Paul & Diane'),
    message, form);
}

/** Page ouverte depuis le lien reçu par e-mail : /login?token=… */
export async function completeLogin(token: string): Promise<boolean> {
  try {
    const { who } = await api.verify(token);
    history.replaceState(null, '', '/');
    await loggedIn(who);
    return true;
  } catch {
    history.replaceState(null, '', '/');
    return false;
  }
}
