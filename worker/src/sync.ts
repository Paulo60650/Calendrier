import type { Change, Kind, Rec, SyncResponse, Who } from '../../shared/types';
import { ID_RE, validateData } from '../../shared/validate';
import { computeReminders, replaceReminders } from './reminders';
import { fail, json, readJson } from './util';

const KINDS: readonly Kind[] = ['event', 'list', 'item', 'date'];
const MAX_CHANGES = 100;

interface Row { id: string; kind: Kind; data: string; updated_at: number; deleted: number }

const toRec = (r: Row): Rec => ({ id: r.id, kind: r.kind, data: JSON.parse(r.data), updatedAt: r.updated_at, deleted: !!r.deleted });

export async function pull(url: URL, env: Env): Promise<Response> {
  const since = Math.max(0, Number(url.searchParams.get('since') ?? 0) || 0);
  const { results } = await env.DB.prepare(
    'SELECT id, kind, data, updated_at, deleted FROM records WHERE updated_at > ? ORDER BY updated_at LIMIT 2000',
  ).bind(since).all<Row>();
  const body: SyncResponse = { records: results.map(toRec), now: Date.now() };
  return json(body);
}

export async function push(request: Request, env: Env, ctx: ExecutionContext, who: Who): Promise<Response> {
  const body = (await readJson(request)) as { changes?: unknown } | null;
  if (!body || !Array.isArray(body.changes) || body.changes.length > MAX_CHANGES) return fail(400, 'Requête invalide.');

  const now = Date.now();
  const tz = env.TIMEZONE;
  const statements: D1PreparedStatement[] = [];
  const reminderJobs: Array<{ id: string; rows: ReturnType<typeof computeReminders> }> = [];

  for (const raw of body.changes as Change[]) {
    if (!raw || typeof raw.id !== 'string' || !ID_RE.test(raw.id) || !KINDS.includes(raw.kind)) return fail(400, 'Modification invalide.');
    const deleted = raw.deleted === true;
    const data = validateData(raw.kind, raw.data);
    if (!data) return fail(400, 'Données invalides.');
    statements.push(
      env.DB.prepare(
        `INSERT INTO records (id, kind, data, updated_at, updated_by, deleted) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(id) DO UPDATE SET data = ?3, updated_at = ?4, updated_by = ?5, deleted = ?6 WHERE kind = ?2`,
      ).bind(raw.id, raw.kind, JSON.stringify(data), now, who, deleted ? 1 : 0),
    );
    reminderJobs.push({ id: raw.id, rows: computeReminders(raw.id, raw.kind, data, deleted, now, tz) });
  }

  if (statements.length) {
    await env.DB.batch(statements);
    for (const job of reminderJobs) await replaceReminders(env.DB, job.id, job.rows);
    ctx.waitUntil(env.HUB.getByName('home').broadcast(JSON.stringify({ t: 'changed', by: who })));
  }
  return json({ ok: true, now });
}
