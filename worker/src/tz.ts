/** Décalage (ms) entre l'heure locale du fuseau et UTC à l'instant donné. */
function offsetAt(ts: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(ts));
  const v = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return Date.UTC(v('year'), v('month') - 1, v('day'), v('hour'), v('minute'), v('second')) - Math.floor(ts / 1000) * 1000;
}

/** Instant UTC (ms) correspondant à "YYYY-MM-DD hh:mm" heure locale du fuseau. */
export function zonedToUtc(day: string, hh: number, mm: number, tz: string): number {
  const [y, m, d] = day.split('-').map(Number);
  const guess = Date.UTC(y!, m! - 1, d!, hh, mm);
  const first = guess - offsetAt(guess, tz);
  return guess - offsetAt(first, tz);
}

export function todayIn(tz: string, now: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Même jour et mois dans l'année donnée ; le 29 février devient le 28 hors année bissextile. */
export function inYear(day: string, year: number): string {
  const [, m, d] = day.split('-');
  const candidate = `${String(year).padStart(4, '0')}-${m}-${d}`;
  const date = new Date(`${candidate}T00:00:00Z`);
  return date.toISOString().slice(0, 10) === candidate ? candidate : `${String(year).padStart(4, '0')}-${m}-28`;
}
