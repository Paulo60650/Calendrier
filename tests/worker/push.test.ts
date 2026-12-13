import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runDueReminders } from '../../worker/src/push';

const b64url = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function fakeBrowserSubscription(endpoint: string, who: 'paul' | 'diane') {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const p256dh = b64url((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
  const auth = b64url(crypto.getRandomValues(new Uint8Array(16)));
  await env.DB.prepare('INSERT INTO push_subs (endpoint, who, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(endpoint, who, p256dh, auth, Date.now()).run();
}

const due = (id: string, target: 'paul' | 'diane' | 'both', at = Date.now() - 1000) =>
  env.DB.prepare('INSERT INTO reminders (id, record_id, fire_at, title, body, target) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, 'rec-' + id, at, 'Dîner', 'Dans 1 h', target).run();

beforeEach(async () => {
  await env.DB.batch(['push_subs', 'reminders', 'records'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});
afterEach(() => vi.unstubAllGlobals());

describe('envoi des rappels', () => {
  it('envoie un push chiffré à la bonne personne, une seule fois', async () => {
    await fakeBrowserSubscription('https://push.test/paul', 'paul');
    await fakeBrowserSubscription('https://push.test/diane', 'diane');
    await due('r1', 'diane');
    const calls: Array<{ url: string; init: RequestInit }> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(null, { status: 201 }); });

    await runDueReminders(env);
    await runDueReminders(env);

    expect(calls.map((c) => c.url)).toEqual(['https://push.test/diane']);
    const headers = new Headers(calls[0]!.init.headers);
    expect(headers.get('authorization')).toMatch(/^vapid t=.+, k=/);
    expect(headers.get('content-encoding')).toBe('aes128gcm');
  });

  it('envoie aux deux pour un rappel commun, et ignore les rappels futurs', async () => {
    await fakeBrowserSubscription('https://push.test/paul', 'paul');
    await fakeBrowserSubscription('https://push.test/diane', 'diane');
    await due('r2', 'both');
    await due('futur', 'both', Date.now() + 3600_000);
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => { urls.push(url); return new Response(null, { status: 201 }); });
    await runDueReminders(env);
    expect(urls.sort()).toEqual(['https://push.test/diane', 'https://push.test/paul']);
  });

  it('supprime un abonnement expiré (410) sans bloquer les autres', async () => {
    await fakeBrowserSubscription('https://push.test/mort', 'paul');
    await fakeBrowserSubscription('https://push.test/vivant', 'paul');
    await due('r3', 'paul');
    vi.stubGlobal('fetch', async (url: string) => new Response(null, { status: url.endsWith('mort') ? 410 : 201 }));
    await runDueReminders(env);
    const left = (await env.DB.prepare('SELECT endpoint FROM push_subs').all<{ endpoint: string }>()).results.map((r) => r.endpoint);
    expect(left).toEqual(['https://push.test/vivant']);
  });

  it("reprogramme l'anniversaire suivant après l'envoi", async () => {
    const id = 'anniv-1234';
    await env.DB.prepare('INSERT INTO records (id, kind, data, updated_at, updated_by, deleted) VALUES (?, ?, ?, ?, ?, 0)')
      .bind(id, 'date', JSON.stringify({ title: 'Paul', kind: 'birthday', date: '1985-03-02', who: 'shared', remindDays: [0] }), Date.now(), 'paul').run();
    await env.DB.prepare('INSERT INTO reminders (id, record_id, fire_at, title, body, target) VALUES (?, ?, ?, ?, ?, ?)')
      .bind('anniv-old', id, Date.now() - 1000, 'Paul', 'Anniversaire aujourd\'hui', 'both').run();
    vi.stubGlobal('fetch', async () => new Response(null, { status: 201 }));
    await runDueReminders(env);
    const next = await env.DB.prepare('SELECT fire_at FROM reminders WHERE record_id = ? AND sent = 0').bind(id).first<{ fire_at: number }>();
    expect(next).not.toBeNull();
    expect(next!.fire_at).toBeGreaterThan(Date.now());
  });
});
