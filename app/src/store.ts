import type { Change, DataByKind, Kind, Rec, Who } from '../../shared/types';
import { api, ApiError } from './api';
import * as db from './db';
import { toast } from './dom';

export type Filter = 'all' | Who | 'shared';
export type Status = 'ok' | 'syncing' | 'offline';

export const state = {
  me: null as Who | null,
  /** true quand on sait si la session est valide (évite d'afficher l'écran de connexion trop tôt). */
  authChecked: false,
  records: new Map<string, Rec>(),
  pending: new Set<string>(),
  filter: 'all' as Filter,
  status: 'ok' as Status,
};

type Listener = () => void;
const listeners = new Set<Listener>();
export const onChange = (fn: Listener) => { listeners.add(fn); return () => listeners.delete(fn); };
const notify = () => listeners.forEach((fn) => fn());

export function setFilter(f: Filter) { state.filter = f; notify(); }

export function all<K extends Kind>(kind: K): Array<Rec<K>> {
  return [...state.records.values()].filter((r) => r.kind === kind && !r.deleted) as Array<Rec<K>>;
}
export const get = <K extends Kind>(id: string) => state.records.get(id) as Rec<K> | undefined;

export const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 24);

/** Enregistre localement tout de suite, puis envoie au serveur dès que possible (même hors ligne). */
export async function save<K extends Kind>(kind: K, id: string, data: DataByKind[K], deleted = false): Promise<void> {
  const rec: Rec<K> = { id, kind, data, updatedAt: Date.now(), deleted };
  state.records.set(id, rec);
  state.pending.add(id);
  notify();
  await Promise.all([db.saveRecords([rec]), db.putOutbox({ id, kind, data, deleted })]);
  void flush();
}

export const remove = <K extends Kind>(kind: K, id: string) => {
  const current = state.records.get(id);
  return save(kind, id, (current?.data ?? {}) as DataByKind[K], true);
};

let flushing: Promise<void> | null = null;
export function flush(): Promise<void> {
  flushing ??= doFlush().finally(() => { flushing = null; });
  return flushing;
}

async function doFlush(): Promise<void> {
  for (;;) {
    const batch = (await db.loadOutbox()).slice(0, 100);
    if (!batch.length) break;
    setStatus('syncing');
    try {
      await api.push(batch);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return signedOut();
      if (e instanceof ApiError && e.status === 400) {
        // Modification refusée par le serveur : on la retire pour ne pas bloquer les suivantes.
        toast('Une modification a été refusée par le serveur.', true);
      } else {
        return setStatus('offline');
      }
    }
    for (const c of batch) { await db.delOutbox(c.id); state.pending.delete(c.id); }
  }
  setStatus('ok');
  await pull();
}

function setStatus(s: Status) { if (state.status !== s) { state.status = s; notify(); } }

export async function pull(): Promise<void> {
  try {
    const since = (await db.getMeta<number>('since')) ?? 0;
    const res = await api.pull(since);
    const fresh: Rec[] = [];
    for (const rec of res.records) {
      if (state.pending.has(rec.id)) continue; // notre version locale n'est pas encore partie
      const known = state.records.get(rec.id);
      if (known && known.updatedAt >= rec.updatedAt && known.deleted === rec.deleted) continue;
      state.records.set(rec.id, rec);
      fresh.push(rec);
    }
    await db.saveRecords(fresh);
    await db.setMeta('since', Math.max(0, res.now - 5000)); // marge : les écritures sont idempotentes
    setStatus('ok');
    if (fresh.length) notify();
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return signedOut();
    setStatus('offline');
  }
}

function signedOut() {
  state.me = null;
  notify();
}

export async function loadLocal(): Promise<void> {
  const [recs, outbox, me] = await Promise.all([db.loadRecords(), db.loadOutbox(), db.getMeta<Who>('me')]);
  for (const r of recs) state.records.set(r.id, r);
  for (const c of outbox as Change[]) state.pending.add(c.id);
  if (me) state.me = me; // affichage immédiat hors ligne ; confirmé ensuite par le serveur
  notify();
}

export async function checkSession(): Promise<void> {
  try {
    const { who } = await api.me();
    state.me = who;
    await db.setMeta('me', who);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) { state.me = null; await db.wipe(); state.records.clear(); state.pending.clear(); }
    // sinon : hors ligne, on garde l'identité locale
  }
  state.authChecked = true;
  notify();
}

export async function loggedIn(who: Who) {
  state.me = who;
  state.authChecked = true;
  await db.setMeta('me', who);
  notify();
  start();
}

export async function logout(): Promise<void> {
  await api.logout().catch(() => {});
  stop();
  await db.wipe();
  state.records.clear();
  state.pending.clear();
  state.me = null;
  notify();
}

// --- Temps réel -----------------------------------------------------------------------------
let ws: WebSocket | null = null;
let retry = 0;
let pingTimer: number | undefined;
let started = false;

function connect() {
  if (!state.me || ws) return;
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ws`;
  const socket = new WebSocket(url);
  ws = socket;
  socket.onopen = () => {
    retry = 0;
    window.clearInterval(pingTimer);
    pingTimer = window.setInterval(() => socket.readyState === WebSocket.OPEN && socket.send('ping'), 30_000);
    void pull();
  };
  socket.onmessage = (ev) => { if (ev.data !== 'pong') void pull(); };
  socket.onclose = () => {
    window.clearInterval(pingTimer);
    ws = null;
    if (started) window.setTimeout(connect, Math.min(30_000, 1000 * 2 ** retry++));
  };
  socket.onerror = () => socket.close();
}

function stop() {
  started = false;
  window.clearInterval(pingTimer);
  ws?.close();
  ws = null;
}

const wake = () => { if (started && document.visibilityState === 'visible') { void flush().then(pull); connect(); } };

export function start() {
  if (started || !state.me) return;
  started = true;
  void flush().then(pull);
  connect();
}
window.addEventListener('online', wake);
window.addEventListener('offline', () => setStatus('offline'));
document.addEventListener('visibilitychange', wake);
