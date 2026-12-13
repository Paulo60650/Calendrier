import { buildPushPayload } from '@block65/webcrypto-web-push';
import type { Who } from '../../shared/types';
import { fail, json, readJson } from './util';
import { computeReminders, replaceReminders } from './reminders';

interface Sub { endpoint: string; p256dh: string; auth: string }

export const publicKey = (env: Env) => json({ key: env.VAPID_PUBLIC_KEY });

export async function subscribe(request: Request, env: Env, who: Who): Promise<Response> {
  const body = (await readJson(request, 4096)) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const { endpoint } = body ?? {};
  const p256dh = body?.keys?.p256dh;
  const auth = body?.keys?.auth;
  if (typeof endpoint !== 'string' || !endpoint.startsWith('https://') || endpoint.length > 1000
    || typeof p256dh !== 'string' || p256dh.length > 200 || typeof auth !== 'string' || auth.length > 100) {
    return fail(400, 'Abonnement invalide.');
  }
  await env.DB.prepare(
    `INSERT INTO push_subs (endpoint, who, p256dh, auth, created_at) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(endpoint) DO UPDATE SET who = ?2, p256dh = ?3, auth = ?4`,
  ).bind(endpoint, who, p256dh, auth, Date.now()).run();
  return json({ ok: true });
}

export async function unsubscribe(request: Request, env: Env, who: Who): Promise<Response> {
  const body = (await readJson(request, 2048)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint !== 'string') return fail(400, 'Requête invalide.');
  await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ? AND who = ?').bind(body.endpoint, who).run();
  return json({ ok: true });
}

export async function sendTo(env: Env, target: 'paul' | 'diane' | 'both', message: { title: string; body: string; tag: string }): Promise<number> {
  const query = target === 'both'
    ? env.DB.prepare('SELECT endpoint, p256dh, auth FROM push_subs')
    : env.DB.prepare('SELECT endpoint, p256dh, auth FROM push_subs WHERE who = ?').bind(target);
  const { results } = await query.all<Sub>();
  let delivered = 0;
  for (const s of results) {
    try {
      const payload = await buildPushPayload(
        { data: JSON.stringify({ ...message, url: '/' }), options: { ttl: 3600, urgency: 'high' } },
        { endpoint: s.endpoint, expirationTime: null, keys: { p256dh: s.p256dh, auth: s.auth } },
        { subject: env.VAPID_SUBJECT, publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY },
      );
      const res = await fetch(s.endpoint, payload);
      if (res.status === 404 || res.status === 410) {
        await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(s.endpoint).run();
      } else if (res.ok) delivered++;
      else console.warn(JSON.stringify({ event: 'push-refused', status: res.status }));
    } catch (e) {
      console.error(JSON.stringify({ event: 'push-error', message: String(e) }));
    }
  }
  return delivered;
}

/** Envoie les rappels échus, puis programme l'occurrence suivante des anniversaires. */
export async function runDueReminders(env: Env, now = Date.now()): Promise<number> {
  const { results } = await env.DB.prepare(
    'SELECT id, record_id, title, body, target FROM reminders WHERE sent = 0 AND fire_at <= ? ORDER BY fire_at LIMIT 50',
  ).bind(now).all<{ id: string; record_id: string; title: string; body: string; target: 'paul' | 'diane' | 'both' }>();

  for (const r of results) {
    // Marqué avant l'envoi : au pire un rappel manqué, jamais un rappel répété chaque minute.
    const claimed = await env.DB.prepare('UPDATE reminders SET sent = 1 WHERE id = ? AND sent = 0').bind(r.id).run();
    if (!claimed.meta.changes) continue;
    await sendTo(env, r.target, { title: r.title, body: r.body, tag: r.id });
  }
  // Programme la suite (occurrence suivante d'un anniversaire, rappels restants).
  for (const recordId of new Set(results.map((r) => r.record_id))) {
    const rec = await env.DB.prepare('SELECT kind, data, deleted FROM records WHERE id = ?').bind(recordId)
      .first<{ kind: 'event' | 'list' | 'item' | 'date'; data: string; deleted: number }>();
    if (rec?.kind === 'date') {
      await replaceReminders(env.DB, recordId, computeReminders(recordId, rec.kind, JSON.parse(rec.data), !!rec.deleted, now, env.TIMEZONE));
    }
  }
  await env.DB.prepare('DELETE FROM reminders WHERE sent = 1 AND fire_at < ?').bind(now - 7 * 86_400_000).run();
  return results.length;
}
