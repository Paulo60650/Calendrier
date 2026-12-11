import { currentUser, logout, requestLink, verifyLink } from './auth';
import { pull, push } from './sync';
import { publicKey, runDueReminders, subscribe, unsubscribe } from './push';
import { fail, json } from './util';

export { Hub } from './hub';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  // Protection CSRF : toute écriture doit venir de notre propre origine.
  if (MUTATING.has(request.method) && request.headers.get('origin') !== url.origin) return fail(403, 'Origine refusée.');

  if (request.method === 'POST' && path === '/api/auth/request') return requestLink(request, env, ctx);
  if (request.method === 'POST' && path === '/api/auth/verify') return verifyLink(request, env);
  if (request.method === 'POST' && path === '/api/auth/logout') return logout(request, env);

  const who = await currentUser(request, env);
  if (!who) return fail(401, 'Non connecté.');

  if (request.method === 'GET' && path === '/api/me') return json({ who });
  if (request.method === 'GET' && path === '/api/sync') return pull(url, env);
  if (request.method === 'POST' && path === '/api/sync') return push(request, env, ctx, who);
  if (request.method === 'GET' && path === '/api/push/key') return publicKey(env);
  if (request.method === 'POST' && path === '/api/push/subscribe') return subscribe(request, env, who);
  if (request.method === 'POST' && path === '/api/push/unsubscribe') return unsubscribe(request, env, who);
  if (request.method === 'GET' && path === '/api/ws') {
    if (request.headers.get('upgrade') !== 'websocket') return fail(426, 'WebSocket requis.');
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return fail(403, 'Origine refusée.');
    return env.HUB.getByName('home').fetch(request);
  }
  return fail(404, 'Introuvable.');
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    try {
      return await route(request, env, ctx);
    } catch (e) {
      console.error(JSON.stringify({ event: 'error', path: new URL(request.url).pathname, message: String(e) }));
      return fail(500, 'Erreur du serveur.');
    }
  },

  async scheduled(_controller, env, ctx): Promise<void> {
    ctx.waitUntil(runDueReminders(env));
  },
} satisfies ExportedHandler<Env>;
