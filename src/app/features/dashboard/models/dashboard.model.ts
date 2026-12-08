import type { HrRequest } from '@features/hr-requests/models/hr-request.model';
import type { PigcoEvent } from '@features/events/models/event.model';

export interface DashboardStat {
  id: string;
  title: string;
  /** `string` (p. ej. "—") cuando la fuente de datos falló y el valor no refleja la realidad. */
  value: number | string;
  description: string;
  icon: string;
  color: 'primary' | 'success' | 'warning' | 'info';
  /** Si está presente, la tarjeta navega a este módulo. */
  route?: string;
}

export interface DashboardActivity {
  id: number;
  title: string;
  description: string;
  date: string;
  icon: string;
}

export interface DashboardData {
  stats: DashboardStat[];
  activities: DashboardActivity[];
  /** Hasta 5 solicitudes pendientes más recientes, para "Requiere tu atención". */
  pendingRequests: HrRequest[];
  /** Total real de solicitudes pendientes (puede ser mayor que `pendingRequests.length`). */
  pendingRequestsTotal: number;
  /** Próximos eventos de la semana en curso (PIGCO, sin Google Calendar), orden ascendente. */
  upcomingEvents: PigcoEvent[];
  /** Total de eventos (PIGCO) que tocan la semana en curso. */
  upcomingEventsThisWeekCount: number;
  /** De esos, cuántos ocurren hoy. */
  todayEventsCount: number;
}
