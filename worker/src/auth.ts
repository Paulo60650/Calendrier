import type { Who } from '../../shared/types';
import { fail, getCookie, json, randomToken, readJson, sha256 } from './util';
import { sendLoginLink } from './mail';

const COOKIE = 'session';
const SESSION_MS = 30 * 24 * 3600_000;
const TOKEN_MS = 15 * 60_000;
const MAX_LINKS_PER_HOUR = 5;

/** "mail=paul,mail=diane" (secret ALLOWED) -> table adresse -> personne. */
export function allowedUsers(env: Env): Map<string, Who> {
  const map = new Map<string, Who>();
  for (const entry of (env.ALLOWED ?? '').split(',')) {
    const [email, who] = entry.split('=').map((s) => s.trim());
    if (email && (who === 'paul' || who === 'diane')) map.set(email.toLowerCase(), who);
  }
  return map;
}

export async function currentUser(request: Request, env: Env): Promise<Who | null> {
  const token = getCookie(request, COOKIE);
  if (!token) return null;
  const row = await env.DB.prepare('SELECT who, expires_at FROM sessions WHERE hash = ?')
    .bind(await sha256(token)).first<{ who: Who; expires_at: number }>();
  return row && row.expires_at > Date.now() ? row.who : null;
}

export async function requestLink(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const body = (await readJson(request, 2048)) as { email?: unknown } | null;
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  // Réponse identique quelle que soit l'adresse : on ne révèle pas qui est autorisé.
  const generic = json({ ok: true });
  if (!email || email.length > 254 || !allowedUsers(env).has(email)) return generic;

  const now = Date.now();
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_tokens WHERE email = ? AND created_at > ?')
    .bind(email, now - 3600_000).first<{ n: number }>();
  if ((recent?.n ?? 0) >= MAX_LINKS_PER_HOUR) return generic;

  const token = randomToken();
  await env.DB.prepare('INSERT INTO login_tokens (hash, email, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256(token), email, now + TOKEN_MS, now).run();
  const link = `${new URL(request.url).origin}/login?token=${token}`;
  ctx.waitUntil(sendLoginLink(env, email, link).catch((e) => console.error(JSON.stringify({ event: 'mail-error', message: String(e) }))));
  return generic;
}

export async function verifyLink(request: Request, env: Env): Promise<Response> {
  const body = (await readJson(request, 2048)) as { token?: unknown } | null;
  if (typeof body?.token !== 'string' || body.token.length > 100) return fail(400, 'Lien invalide.');

  const now = Date.now();
  const hash = await sha256(body.token);
  // UPDATE ... RETURNING : consommation atomique, le jeton ne sert qu'une fois.
  const row = await env.DB.prepare('UPDATE login_tokens SET used = 1 WHERE hash = ? AND used = 0 AND expires_at > ? RETURNING email')
    .bind(hash, now).first<{ email: string }>();
  const who = row ? allowedUsers(env).get(row.email) : undefined;
  if (!who) return fail(400, 'Lien invalide ou expiré.');

  const session = randomToken();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (hash, who, expires_at) VALUES (?, ?, ?)').bind(await sha256(session), who, now + SESSION_MS),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM login_tokens WHERE expires_at < ?').bind(now - 86_400_000),
  ]);
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return json({ who }, 200, {
    'set-cookie': `${COOKIE}=${session}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MS / 1000}${secure}`,
  });
}

export async function logout(request: Request, env: Env): Promise<Response> {
  const token = getCookie(request, COOKIE);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE hash = ?').bind(await sha256(token)).run();
  return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0` });
}
