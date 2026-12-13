import type { EventData } from '../../shared/types';
import { addDays, parseYmd, ymd } from './dates';

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
const day = (s: string) => s.replace(/-/g, '');

export function escapeText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
}

/** Lignes limitées à 75 octets (RFC 5545), découpées sans casser un caractère. */
export function fold(line: string): string {
  const enc = new TextEncoder();
  let out = '';
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > 75) { out += '\r\n '; size = 1; }
    out += ch;
    size += n;
  }
  return out;
}

export function buildIcs(events: Array<{ id: string; data: EventData }>, now = new Date()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Paul et Diane//Calendrier//FR', 'CALSCALE:GREGORIAN'];
  for (const { id, data: e } of events) {
    lines.push('BEGIN:VEVENT', `UID:${id}@calendrier`, `DTSTAMP:${stamp(now)}`);
    if (e.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${day(e.start)}`, `DTEND;VALUE=DATE:${day(ymd(addDays(parseYmd(e.end), 1)))}`);
    } else {
      lines.push(`DTSTART:${stamp(new Date(e.start))}`, `DTEND:${stamp(new Date(e.end))}`);
    }
    lines.push(`SUMMARY:${escapeText(e.title)}`);
    if (e.place) lines.push(`LOCATION:${escapeText(e.place)}`);
    if (e.notes) lines.push(`DESCRIPTION:${escapeText(e.notes)}`);
    for (const m of e.remind) {
      // Journée entière : la durée est comptée depuis 00:00, donc on décale de 9 h pour viser 09:00.
      const minutes = e.allDay ? Math.max(0, m - 540) : m;
      const trigger = e.allDay && m < 540 ? `PT${540 - m}M` : `-PT${minutes}M`;
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(e.title)}`, `TRIGGER:${trigger}`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function downloadIcs(name: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
