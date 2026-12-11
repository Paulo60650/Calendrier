import type { DataByKind, Kind, Owner, Who } from './types';

export const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number, min = 0): string | null =>
  typeof v === 'string' && v.length >= min && v.length <= max ? v : null;

export function isRealDay(s: unknown): s is string {
  if (typeof s !== 'string' || !DAY_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function isInstant(s: unknown): s is string {
  return typeof s === 'string' && INSTANT_RE.test(s) && !Number.isNaN(Date.parse(s));
}

const owner = (v: unknown): Owner | null => (v === 'paul' || v === 'diane' || v === 'shared' ? v : null);
const who = (v: unknown): Who | null => (v === 'paul' || v === 'diane' ? v : null);

function intList(v: unknown, max: number, count: number): number[] | null {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > count) return null;
  const out: number[] = [];
  for (const n of v) {
    if (!Number.isInteger(n) || (n as number) < 0 || (n as number) > max) return null;
    out.push(n as number);
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

/** Retourne les données nettoyées, ou null si invalides (aucun champ inconnu n'est conservé). */
export function validateData<K extends Kind>(kind: K, raw: unknown): DataByKind[K] | null {
  if (!isObj(raw)) return null;
  const r = raw;
  switch (kind) {
    case 'event': {
      const title = str(r.title, 200, 1)?.trim();
      const o = owner(r.owner);
      const place = r.place === undefined ? '' : str(r.place, 200);
      const notes = r.notes === undefined ? '' : str(r.notes, 2000);
      const remind = intList(r.remind, 40320, 5);
      if (!title || !o || place === null || notes === null || !remind || typeof r.allDay !== 'boolean') return null;
      const { start, end, allDay } = r as { start: unknown; end: unknown; allDay: boolean };
      const ok = allDay
        ? isRealDay(start) && isRealDay(end)
        : isInstant(start) && isInstant(end);
      if (!ok || (end as string) < (start as string)) return null;
      return { title, owner: o, allDay, start: start as string, end: end as string, place, notes, remind } as DataByKind[K];
    }
    case 'list': {
      const name = str(r.name, 60, 1)?.trim();
      const emoji = r.emoji === undefined ? '' : str(r.emoji, 16);
      if (!name || emoji === null) return null;
      return { name, emoji } as DataByKind[K];
    }
    case 'item': {
      const text = str(r.text, 200, 1)?.trim();
      const listId = typeof r.listId === 'string' && ID_RE.test(r.listId) ? r.listId : null;
      const order = typeof r.order === 'number' && Number.isFinite(r.order) ? r.order : null;
      const doneBy = r.doneBy === undefined || r.doneBy === null ? undefined : who(r.doneBy);
      if (!text || !listId || order === null || typeof r.done !== 'boolean' || doneBy === null) return null;
      return { listId, text, done: r.done, doneBy, order } as DataByKind[K];
    }
    case 'date': {
      const title = str(r.title, 200, 1)?.trim();
      const o = owner(r.who);
      const remindDays = intList(r.remindDays, 365, 5);
      if (!title || !o || !remindDays || !isRealDay(r.date)) return null;
      if (r.kind !== 'birthday' && r.kind !== 'countdown') return null;
      return { title, kind: r.kind, date: r.date, who: o, remindDays } as DataByKind[K];
    }
    default:
      return null;
  }
}
