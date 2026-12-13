import type { DateData, EventData } from '../../shared/types';

export const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y!, m! - 1, d!);
}

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const today = () => parseYmd(ymd(new Date()));

/** Lundi de la semaine de d. */
export function startOfWeek(d: Date): Date {
  return addDays(d, -((d.getDay() + 6) % 7));
}

/** Grille de 6 semaines (42 jours) commençant un lundi. */
export function monthGrid(year: number, month: number): Date[] {
  const first = startOfWeek(new Date(year, month, 1));
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

const f = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', opts);
export const fmtMonth = (d: Date) => f({ month: 'long', year: 'numeric' }).format(d);
export const fmtDayLong = (d: Date) => f({ weekday: 'long', day: 'numeric', month: 'long' }).format(d);
export const fmtDayShort = (d: Date) => f({ weekday: 'short', day: 'numeric', month: 'short' }).format(d);
export const fmtTime = (d: Date) => f({ hour: '2-digit', minute: '2-digit' }).format(d);
export const weekdayShort = (d: Date) => f({ weekday: 'short' }).format(d).replace('.', '');

/** Premier et dernier jour local d'un événement (la fin exacte à minuit ne déborde pas). */
export function eventSpan(e: EventData): { first: string; last: string } {
  if (e.allDay) return { first: e.start, last: e.end };
  const start = new Date(e.start);
  const end = new Date(e.end);
  const last = end > start && end.getHours() === 0 && end.getMinutes() === 0 ? new Date(end.getTime() - 1) : end;
  return { first: ymd(start), last: ymd(last) };
}

export function occursOn(e: EventData, day: string): boolean {
  const { first, last } = eventSpan(e);
  return first <= day && day <= last;
}

export function eventTimeLabel(e: EventData, day?: string): string {
  if (e.allDay) return 'Journée';
  const start = new Date(e.start);
  const end = new Date(e.end);
  const { first, last } = eventSpan(e);
  if (day && first !== last) {
    if (day === first) return `dès ${fmtTime(start)}`;
    if (day === last) return `jusqu'à ${fmtTime(end)}`;
    return 'Toute la journée';
  }
  return e.start === e.end ? fmtTime(start) : `${fmtTime(start)} – ${fmtTime(end)}`;
}

/** Prochaine date (≥ aujourd'hui) d'un anniversaire ou d'un compte à rebours. */
export function nextOccurrence(d: DateData, from = today()): Date {
  const base = parseYmd(d.date);
  if (d.kind === 'countdown') return base;
  let year = from.getFullYear();
  const at = (y: number) => {
    const c = new Date(y, base.getMonth(), base.getDate());
    return c.getMonth() !== base.getMonth() ? new Date(y, base.getMonth(), 28) : c; // 29 février
  };
  let next = at(year);
  if (next < from) next = at(++year);
  return next;
}

export const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 86_400_000);

export function ageOn(d: DateData, occurrence: Date): number | null {
  const born = Number(d.date.slice(0, 4));
  return d.kind === 'birthday' && born >= 1900 ? occurrence.getFullYear() - born : null;
}

export function relativeDay(n: number): string {
  if (n === 0) return "aujourd'hui";
  if (n === 1) return 'demain';
  if (n === -1) return 'hier';
  return n > 0 ? `dans ${n} jours` : `il y a ${-n} jours`;
}
