import type { DateData, EventData, Kind } from '../../shared/types';
import { addDays, inYear, todayIn, zonedToUtc } from './tz';

export interface ReminderRow {
  id: string;
  recordId: string;
  fireAt: number;
  title: string;
  body: string;
  target: 'paul' | 'diane' | 'both';
}

const REMINDER_HOUR = 9;

function lead(minutes: number): string {
  if (minutes === 0) return 'Maintenant';
  if (minutes < 60) return `Dans ${minutes} min`;
  if (minutes < 1440) return `Dans ${Math.round(minutes / 60)} h`;
  const days = Math.round(minutes / 1440);
  return `Dans ${days} jour${days > 1 ? 's' : ''}`;
}

function fmt(ts: number, tz: string, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: tz, ...opts }).format(new Date(ts));
}

const targetOf = (o: 'paul' | 'diane' | 'shared'): ReminderRow['target'] => (o === 'shared' ? 'both' : o);

function eventReminders(id: string, e: EventData, now: number, tz: string): ReminderRow[] {
  const startTs = e.allDay ? zonedToUtc(e.start, REMINDER_HOUR, 0, tz) : Date.parse(e.start);
  return e.remind
    .map((m) => ({ m, fireAt: startTs - m * 60_000 }))
    .filter(({ fireAt }) => fireAt > now)
    .map(({ m, fireAt }) => {
      const when = e.allDay
        ? fmt(Date.parse(`${e.start}T12:00:00Z`), 'UTC', { weekday: 'long', day: 'numeric', month: 'long' })
        : fmt(startTs, tz, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      return {
        id: `${id}:${fireAt}`, recordId: id, fireAt, target: targetOf(e.owner),
        title: e.title, body: `${lead(m)} · ${when}${e.place ? ` · ${e.place}` : ''}`,
      };
    });
}

function dateReminders(id: string, d: DateData, now: number, tz: string): ReminderRow[] {
  const today = todayIn(tz, now);
  let occurrence = d.date;
  if (d.kind === 'birthday') {
    let year = Number(today.slice(0, 4));
    occurrence = inYear(d.date, year);
    // Passe à l'année suivante tant que le dernier rappel possible (le jour même à 09:00) est dépassé.
    while (zonedToUtc(occurrence, REMINDER_HOUR, 0, tz) <= now) occurrence = inYear(d.date, ++year);
  }
  const birthYear = Number(d.date.slice(0, 4));
  const age = d.kind === 'birthday' && birthYear >= 1900 ? Number(occurrence.slice(0, 4)) - birthYear : null;

  return d.remindDays
    .map((days) => ({ days, fireAt: zonedToUtc(addDays(occurrence, -days), REMINDER_HOUR, 0, tz) }))
    .filter(({ fireAt }) => fireAt > now)
    .map(({ days, fireAt }) => {
      const when = days === 0 ? "aujourd'hui" : days === 1 ? 'demain' : `dans ${days} jours`;
      const body = d.kind === 'birthday'
        ? `Anniversaire ${when}${age ? ` · ${age} ans` : ''}`
        : `C'est ${when}`;
      return { id: `${id}:${fireAt}`, recordId: id, fireAt, target: targetOf(d.who), title: d.title, body };
    });
}

/** Rappels à venir d'un enregistrement (aucun pour une liste, un élément ou un enregistrement supprimé). */
export function computeReminders(
  id: string, kind: Kind, data: unknown, deleted: boolean, now: number, tz: string,
): ReminderRow[] {
  if (deleted) return [];
  if (kind === 'event') return eventReminders(id, data as EventData, now, tz);
  if (kind === 'date') return dateReminders(id, data as DateData, now, tz);
  return [];
}

export async function replaceReminders(db: D1Database, id: string, rows: ReminderRow[]): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM reminders WHERE record_id = ? AND sent = 0').bind(id),
    ...rows.map((r) =>
      db.prepare('INSERT OR IGNORE INTO reminders (id, record_id, fire_at, title, body, target) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(r.id, r.recordId, r.fireAt, r.title, r.body, r.target)),
  ]);
}
