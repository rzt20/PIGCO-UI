import type { EventTimeStatus, PigcoEvent } from '@features/events/models/event.model';
import type { GoogleCalendarEvent } from '@features/google-calendar/models/google-calendar.model';
import { addDays, endOfDay, hashString, startOfDay } from '@shared/utils';

/**
 * Lógica pura de la cuadrícula del calendario (sin Angular).
 * Todo lo que no dependa del estado del componente vive aquí para modificarlo en un solo lugar.
 */

export const DAYS_PER_WEEK = 7;
export const WEEKS_IN_GRID = 6;
export const MAX_EVENTS_PER_DAY = 2;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const MONTH_ABBREVIATIONS = [
  'ENE',
  'FEB',
  'MAR',
  'ABR',
  'MAY',
  'JUN',
  'JUL',
  'AGO',
  'SEP',
  'OCT',
  'NOV',
  'DIC',
];

// ---------- Tipos ----------

export interface Summary {
  total: number;
  upcoming: number;
  ongoing: number;
  finished: number;
}

/** Forma común para poder reutilizar las utilidades de fecha con ambos orígenes. */
export interface CalendarEventLike {
  title: string;
  startDate: string;
  endDate: string;
  description?: string | null;
  location?: string | null;
}

/** Entrada ya normalizada de la cuadrícula: evento PIGCO o evento de Google. */
export interface PigcoCalendarEntry {
  key: string;
  kind: 'pigco';
  event: PigcoEvent;
}

export interface GoogleCalendarEntry {
  key: string;
  kind: 'google';
  event: GoogleCalendarEvent;
}

export type CalendarEntry = PigcoCalendarEntry | GoogleCalendarEntry;

export interface CalendarDay {
  date: Date;
  iso: string;
  dayNumber: number;
  inMonth: boolean;
  isToday: boolean;
  entries: CalendarEntry[];
}

// ---------- Fechas ----------

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function endOfMonth(date: Date): Date {
  return endOfDay(new Date(date.getFullYear(), date.getMonth() + 1, 0));
}

export function toIsoDay(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');

  return `${date.getFullYear()}-${month}-${day}`;
}

/** Primer día (domingo) de la cuadrícula que muestra `month`. */
function getGridStart(month: Date): Date {
  const firstOfMonth = startOfMonth(month);

  return addDays(firstOfMonth, -firstOfMonth.getDay());
}

/** Rango completo (6 semanas) que cubre la cuadrícula del mes, usado para consultar ambos orígenes. */
export function getGridRange(month: Date): { start: Date; end: Date } {
  const start = getGridStart(month);

  return { start, end: endOfDay(addDays(start, DAYS_PER_WEEK * WEEKS_IN_GRID - 1)) };
}

// ---------- Estado temporal ----------

export function getEventTimeStatus(event: CalendarEventLike, now: number): EventTimeStatus {
  if (Date.parse(event.endDate) < now) {
    return 'FINISHED';
  }

  return Date.parse(event.startDate) > now ? 'UPCOMING' : 'ONGOING';
}

/** Cuenta los eventos que tocan el mes por estado temporal. */
export function summarizeMonth(month: Date, events: CalendarEventLike[], now: number): Summary {
  const monthStart = startOfMonth(month).getTime();
  const monthEnd = endOfMonth(month).getTime();

  const summary: Summary = { total: 0, upcoming: 0, ongoing: 0, finished: 0 };

  for (const event of events) {
    if (Date.parse(event.startDate) > monthEnd || Date.parse(event.endDate) < monthStart) {
      continue;
    }

    summary.total++;

    switch (getEventTimeStatus(event, now)) {
      case 'UPCOMING':
        summary.upcoming++;
        break;
      case 'ONGOING':
        summary.ongoing++;
        break;
      case 'FINISHED':
        summary.finished++;
        break;
    }
  }

  return summary;
}

// ---------- Cuadrícula ----------

export function toCalendarEntries(
  events: PigcoEvent[],
  googleEvents: GoogleCalendarEvent[],
): CalendarEntry[] {
  return [
    ...events.map((event): CalendarEntry => ({ key: `pigco-${event.id}`, kind: 'pigco', event })),
    ...googleEvents.map((event): CalendarEntry => ({
      key: `google-${event.id}`,
      kind: 'google',
      event,
    })),
  ];
}

export function occursOnDay(event: CalendarEventLike, date: Date): boolean {
  const dayStart = startOfDay(date).getTime();
  const dayEnd = dayStart + MS_PER_DAY;

  return Date.parse(event.startDate) < dayEnd && Date.parse(event.endDate) > dayStart;
}

export function buildCalendarDays(month: Date, entries: CalendarEntry[]): CalendarDay[] {
  const gridStart = getGridStart(month);
  const today = toIsoDay(new Date());

  const days: CalendarDay[] = [];

  for (let index = 0; index < DAYS_PER_WEEK * WEEKS_IN_GRID; index++) {
    const date = addDays(gridStart, index);
    const iso = toIsoDay(date);

    days.push({
      date,
      iso,
      dayNumber: date.getDate(),
      inMonth: date.getMonth() === month.getMonth() && date.getFullYear() === month.getFullYear(),
      isToday: iso === today,
      entries: entries.filter((entry) => occursOnDay(entry.event, date)),
    });
  }

  return days;
}

export function chunkWeeks(days: CalendarDay[]): CalendarDay[][] {
  const weeks: CalendarDay[][] = [];

  for (let index = 0; index < days.length; index += DAYS_PER_WEEK) {
    weeks.push(days.slice(index, index + DAYS_PER_WEEK));
  }

  return weeks;
}

// ---------- Color ----------

const EVENT_COLOR_PALETTE = [
  'primary',
  'success',
  'accent',
  'info',
  'danger',
  'warning',
  'secondary',
] as const;

/** Clase de color estable para un evento según su id. */
export function getEventColorClass(eventId: string): string {
  const color = EVENT_COLOR_PALETTE[hashString(eventId) % EVENT_COLOR_PALETTE.length] ?? 'primary';

  return `event-color-${color}`;
}
