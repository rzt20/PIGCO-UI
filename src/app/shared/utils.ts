import { formatDate } from '@angular/common';

export const LOCALE = 'es-MX';
export const DATE_FORMAT = 'dd/MM/yyyy';
export const TIME_FORMAT = 'HH:mm';
export const DATE_TIME_FORMAT = `${DATE_FORMAT} ${TIME_FORMAT}`;

/**
 * Rango de fechas (`yyyy-MM-dd`) para mostrar el periodo de una solicitud o
 * proceso: "dd/MM/yyyy" si son el mismo día, o "inicio – fin" si no. Se
 * formatea en UTC para que la zona horaria del navegador no recorra el día.
 */
export function formatDateRange(startDate: string, endDate: string): string {
  if (!startDate || !endDate) {
    return '';
  }

  const start = formatDate(startDate, DATE_FORMAT, LOCALE, 'UTC');
  const end = formatDate(endDate, DATE_FORMAT, LOCALE, 'UTC');

  return start === end ? start : `${start} – ${end}`;
}

/**
 * Orden de las listas: lo más reciente primero. Devuelve una copia; no modifica el
 * arreglo original. El backend ya pagina en este orden donde lo soporta; aplicarlo
 * también aquí garantiza el mismo orden dentro de cada página.
 */
export function sortByNewest<T extends { createdAt: string }>(items: readonly T[]): T[] {
  return [...items].sort(
    (first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt),
  );
}

/** Orden de las listas: lo más antiguo primero. Devuelve una copia; no modifica el arreglo original. */
export function sortByOldest<T extends { createdAt: string }>(items: readonly T[]): T[] {
  return [...items].sort(
    (first, second) => Date.parse(first.createdAt) - Date.parse(second.createdAt),
  );
}

/** "N solicitud/solicitudes", "N evento/eventos": singular si `count` es 1. */
export function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function endOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Hash determinista (mismo algoritmo en toda la app) para asignar un color/tono estable a un texto. */
export function hashString(value: string): number {
  let hash = 0;

  for (let index = 0; index < value.length; index++) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }

  return hash;
}

/** Tonos de la paleta PIGCO (insignias, iconos, tarjetas de resumen y grupos por estado). */
export type Tone = 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'danger' | 'accent';

/** Grupo de una lista agrupada por estado (ver `.status-group` en _components.scss). */
export interface StatusGroup<T> {
  key: string;
  label: string;
  tone: Tone;
  /** id del título, para enlazarlo con `aria-labelledby`. */
  headingId: string;
  items: T[];
}

/**
 * Ordena "lo más nuevo primero" aunque no todos los elementos traigan fecha:
 * 1. Los creados en esta sesión (`recentIds`, del más nuevo al más antiguo).
 * 2. Los que traen `createdAt`, del más reciente al más antiguo.
 * 3. El resto conserva el orden en que llegó del backend.
 */
export function orderNewestFirst<T extends { id: string; createdAt?: string | null }>(
  items: readonly T[],
  recentIds: readonly string[] = [],
): T[] {
  const recentRank = (item: T): number => {
    const rank = recentIds.indexOf(item.id);
    return rank === -1 ? Number.MAX_SAFE_INTEGER : rank;
  };
  const time = (item: T): number => (item.createdAt ? Date.parse(item.createdAt) : Number.NaN);

  return items
    .map((item, index) => ({ item, index }))
    .sort((first, second) => {
      const byRecent = recentRank(first.item) - recentRank(second.item);

      if (byRecent !== 0) {
        return byRecent;
      }

      const firstTime = time(first.item);
      const secondTime = time(second.item);

      if (!Number.isNaN(firstTime) && !Number.isNaN(secondTime) && firstTime !== secondTime) {
        return secondTime - firstTime;
      }

      return first.index - second.index;
    })
    .map(({ item }) => item);
}

/** true en Mac/iPhone/iPad: para mostrar "⌘" en vez de "Ctrl" en atajos de teclado. */
export function isAppleDevice(): boolean {
  return /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
}

/** "Laura Gutiérrez Ramos" → "LG": iniciales de las dos primeras palabras del nombre. */
export function getInitials(fullName: string | null | undefined): string {
  return (fullName ?? '')
    .trim()
    .split(/\s+/)
    .filter((name) => name.length > 0)
    .slice(0, 2)
    .map((name) => name.charAt(0).toUpperCase())
    .join('');
}
