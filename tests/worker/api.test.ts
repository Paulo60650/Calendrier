import { env, exports } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../../worker/src/index';

const ORIGIN = 'https://cal.test';
const uid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 20);

async function call(path: string, init: RequestInit & { json?: unknown; cookie?: string; origin?: string | null } = {}) {
  const headers = new Headers(init.headers);
  if (init.json !== undefined) headers.set('content-type', 'application/json');
  if (init.cookie) headers.set('cookie', init.cookie);
  if (init.origin !== null && init.method && init.method !== 'GET') headers.set('origin', init.origin ?? ORIGIN);
  const ctx = createExecutionContext();
  const res = await worker.fetch(
    new Request(`${ORIGIN}${path}`, { ...init, headers, body: init.json !== undefined ? JSON.stringify(init.json) : init.body }) as never,
    env, ctx,
  );
  await waitOnExecutionContext(ctx);
  return res;
}

/** Connexion complète par lien magique ; retourne le cookie de session. */
async function login(email: string): Promise<string> {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  expect((await call('/api/auth/request', { method: 'POST', json: { email } })).status).toBe(200);
  const sent = log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('magic-link')).at(-1)!;
  log.mockRestore();
  const token = new URL(JSON.parse(sent).link).searchParams.get('token')!;
  const res = await call('/api/auth/verify', { method: 'POST', json: { token } });
  expect(res.status).toBe(200);
  return res.headers.get('set-cookie')!.split(';')[0]!;
}

const event = (over: Record<string, unknown> = {}) => ({
  title: 'Dîner', owner: 'shared', allDay: false, start: '2030-05-01T18:00:00.000Z', end: '2030-05-01T20:00:00.000Z', remind: [60], ...over,
});

beforeEach(async () => {
  await env.DB.batch(['records', 'login_tokens', 'sessions', 'push_subs', 'reminders'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

describe('connexion', () => {
  it('refuse les requêtes sans session', async () => {
    expect((await call('/api/sync')).status).toBe(401);
    expect((await call('/api/me')).status).toBe(401);
  });

  it("n'envoie rien aux adresses non autorisées, sans le révéler", async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const res = await call('/api/auth/request', { method: 'POST', json: { email: 'intrus@test.dev' } });
    expect(res.status).toBe(200);
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
    const { results } = await env.DB.prepare('SELECT * FROM login_tokens').all();
    expect(results).toHaveLength(0);
  });

  it('connecte Paul et Diane avec leur propre identité', async () => {
    const paul = await login('PAUL@test.dev');
    const diane = await login('diane@test.dev');
    expect(await (await call('/api/me', { cookie: paul })).json()).toEqual({ who: 'paul' });
    expect(await (await call('/api/me', { cookie: diane })).json()).toEqual({ who: 'diane' });
  });

  it('un lien ne sert qu\'une fois et expire', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await call('/api/auth/request', { method: 'POST', json: { email: 'paul@test.dev' } });
    const token = new URL(JSON.parse(String(log.mock.calls.at(-1)![0])).link).searchParams.get('token')!;
    log.mockRestore();
    expect((await call('/api/auth/verify', { method: 'POST', json: { token } })).status).toBe(200);
    expect((await call('/api/auth/verify', { method: 'POST', json: { token } })).status).toBe(400);

    const old = 'expired-token-value';
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(old));
    const b64 = btoa(String.fromCharCode(...new Uint8Array(hash))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    await env.DB.prepare('INSERT INTO login_tokens (hash, email, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .bind(b64, 'paul@test.dev', Date.now() - 1000, Date.now() - 2000).run();
    expect((await call('/api/auth/verify', { method: 'POST', json: { token: old } })).status).toBe(400);
  });

  it('limite le nombre de liens par heure', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    for (let i = 0; i < 8; i++) await call('/api/auth/request', { method: 'POST', json: { email: 'paul@test.dev' } });
    log.mockRestore();
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_tokens').first<{ n: number }>();
    expect(n!.n).toBe(5);
  });

  it('refuse les écritures venant d\'une autre origine (CSRF)', async () => {
    const cookie = await login('paul@test.dev');
    const res = await call('/api/sync', { method: 'POST', cookie, json: { changes: [] }, origin: 'https://evil.test' });
    expect(res.status).toBe(403);
    expect((await call('/api/sync', { method: 'POST', cookie, json: { changes: [] }, origin: null })).status).toBe(403);
  });

  it('la déconnexion invalide la session', async () => {
    const cookie = await login('paul@test.dev');
    await call('/api/auth/logout', { method: 'POST', cookie });
    expect((await call('/api/me', { cookie })).status).toBe(401);
  });
});

describe('synchronisation', () => {
  it('enregistre, relit et supprime (suppression logique)', async () => {
    const cookie = await login('paul@test.dev');
    const id = uid();
    const push = await call('/api/sync', { method: 'POST', cookie, json: { changes: [{ id, kind: 'event', data: event() }] } });
    expect(push.status).toBe(200);

    const pulled = await (await call('/api/sync?since=0', { cookie })).json() as { records: Array<{ id: string; deleted: boolean; data: { title: string } }> };
    expect(pulled.records).toHaveLength(1);
    expect(pulled.records[0]!.data.title).toBe('Dîner');

    await call('/api/sync', { method: 'POST', cookie, json: { changes: [{ id, kind: 'event', data: event(), deleted: true }] } });
    const after = await (await call('/api/sync?since=0', { cookie })).json() as { records: Array<{ deleted: boolean }> };
    expect(after.records[0]!.deleted).toBe(true);
  });

  it('ne renvoie que les changements récents', async () => {
    const cookie = await login('paul@test.dev');
    await call('/api/sync', { method: 'POST', cookie, json: { changes: [{ id: uid(), kind: 'event', data: event() }] } });
    const { now } = await (await call('/api/sync?since=0', { cookie })).json() as { now: number };
    const later = await (await call(`/api/sync?since=${now + 1000}`, { cookie })).json() as { records: unknown[] };
    expect(later.records).toHaveLength(0);
  });

  it.each([
    ['titre vide', { title: '' }],
    ['propriétaire inconnu', { owner: 'bob' }],
    ['fin avant début', { end: '2030-05-01T10:00:00.000Z' }],
    ['rappel négatif', { remind: [-5] }],
    ['date impossible (journée entière)', { allDay: true, start: '2030-02-31', end: '2030-02-31' }],
  ])('rejette %s', async (_name, over) => {
    const cookie = await login('paul@test.dev');
    const res = await call('/api/sync', { method: 'POST', cookie, json: { changes: [{ id: uid(), kind: 'event', data: event(over) }] } });
    expect(res.status).toBe(400);
  });

  it('rejette un identifiant ou un type invalide, et trop de modifications', async () => {
    const cookie = await login('paul@test.dev');
    expect((await call('/api/sync', { method: 'POST', cookie, json: { changes: [{ id: "x'; DROP", kind: 'event', data: event() }] } })).status).toBe(400);
    expect((await call('/api/sync', { method: 'POST', cookie, json: { changes: [{ id: uid(), kind: 'autre', data: event() }] } })).status).toBe(400);
    const many = Array.from({ length: 101 }, () => ({ id: uid(), kind: 'event', data: event() }));
    expect((await call('/api/sync', { method: 'POST', cookie, json: { changes: many } })).status).toBe(400);
  });

  it('un type ne peut pas être modifié en réutilisant un identifiant existant', async () => {
    const cookie = await login('paul@test.dev');
    const id = uid();
    await call('/api/sync', { method: 'POST', cookie, json: { changes: [{ id, kind: 'event', data: event() }] } });
    await call('/api/sync', { method: 'POST', cookie, json: { changes: [{ id, kind: 'list', data: { name: 'Courses' } }] } });
    const { records } = await (await call('/api/sync?since=0', { cookie })).json() as { records: Array<{ kind: string }> };
    expect(records[0]!.kind).toBe('event');
  });

  it('conserve les listes et leurs éléments', async () => {
    const cookie = await login('diane@test.dev');
    const listId = uid();
    const res = await call('/api/sync', { method: 'POST', cookie, json: { changes: [
      { id: listId, kind: 'list', data: { name: 'Courses', emoji: '🛒' } },
      { id: uid(), kind: 'item', data: { listId, text: 'Lait', done: true, doneBy: 'diane', order: 1 } },
    ] } });
    expect(res.status).toBe(200);
    const { records } = await (await call('/api/sync?since=0', { cookie })).json() as { records: unknown[] };
    expect(records).toHaveLength(2);
  });
});

describe('rappels', () => {
  it('crée un rappel par échéance et le recalcule à la modification', async () => {
    const cookie = await login('paul@test.dev');
    const id = uid();
    await call('/api/sync', { method: 'POST', cookie, json: { changes: [{ id, kind: 'event', data: event({ owner: 'diane', remind: [60, 1440] }) }] } });
    const rows = (await env.DB.prepare('SELECT fire_at, target, body FROM reminders WHERE record_id = ? ORDER BY fire_at').bind(id).all<{ fire_at: number; target: string; body: string }>()).results;
    expect(rows.map((r) => r.target)).toEqual(['diane', 'diane']);
    expect(rows[1]!.fire_at).toBe(Date.parse('2030-05-01T17:00:00.000Z'));
    expect(rows[0]!.body).toContain('Dans 1 jour');

    await call('/api/sync', { method: 'POST', cookie, json: { changes: [{ id, kind: 'event', data: event({ remind: [] }) }] } });
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM reminders WHERE record_id = ?').bind(id).first<{ n: number }>())!.n).toBe(0);
  });

  it('programme les rappels d\'un anniversaire à 09:00 heure de Paris', async () => {
    const cookie = await login('paul@test.dev');
    const id = uid();
    await call('/api/sync', { method: 'POST', cookie, json: { changes: [{ id, kind: 'date', data: { title: 'Diane', kind: 'birthday', date: '1990-07-14', who: 'shared', remindDays: [0, 7] } }] } });
    const rows = (await env.DB.prepare('SELECT fire_at, target, body FROM reminders WHERE record_id = ? ORDER BY fire_at').bind(id).all<{ fire_at: number; target: string; body: string }>()).results;
    expect(rows).toHaveLength(2);
    expect(rows[0]!.target).toBe('both');
    const second = new Date(rows[1]!.fire_at);
    expect(second.toISOString().slice(5, 16)).toBe('07-14T07:00'); // 09:00 en été à Paris = 07:00 UTC
    expect(rows[1]!.body).toMatch(/Anniversaire aujourd'hui · \d+ ans/);
  });
});

describe('rendu statique', () => {
  it('le serveur répond 404 JSON sur une route inconnue', async () => {
    const cookie = await login('paul@test.dev');
    const res = await call('/api/nope', { cookie });
    expect(res.status).toBe(404);
  });
});

void exports;
