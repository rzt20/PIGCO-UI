import { inject, Injectable } from '@angular/core';
import { catchError, EMPTY, expand, forkJoin, map, of, reduce, switchMap } from 'rxjs';
import type { Observable } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import type {
  DashboardActivity,
  DashboardData,
  DashboardStat,
} from '@features/dashboard/models/dashboard.model';
import { EmployeesService } from '@features/employees/services/employees.service';
import { EventsService } from '@features/events/services/events.service';
import type { EventPage, PigcoEvent } from '@features/events/models/event.model';
import { HrRequestsService } from '@features/hr-requests/services/hr-requests.service';
import type { HrRequest, HrRequestPage } from '@features/hr-requests/models/hr-request.model';
import { KnowledgeBaseService } from '@features/knowledge-base/services/knowledge-base.service';
import { OnboardingService } from '@features/onboarding/services/onboarding.service';
import type { ChecklistPage } from '@features/onboarding/models/onboarding.model';
import { Clock } from '@shared/clock';
import { formatRelativeTime } from '@features/notifications/notification.utils';
import { addDays, endOfDay, startOfDay } from '@shared/utils';

/** Contenido estático de Inicio: las cifras del resumen sí se calculan con datos reales. */
export const DASHBOARD_ACTIVITIES: DashboardActivity[] = [
  {
    id: 1,
    title: 'Nuevo empleado registrado',
    description: 'Se agregó un nuevo integrante al directorio.',
    date: '2026-11-04',
    icon: 'bi-person-plus',
  },
  {
    id: 2,
    title: 'Solicitud pendiente',
    description: 'Hay una solicitud de Capital Humano (CCHH) esperando revisión.',
    date: '2026-11-03',
    icon: 'bi-clock-history',
  },
  {
    id: 3,
    title: 'Próximo evento',
    description: 'Se acerca una actividad organizacional.',
    date: '2026-11-02',
    icon: 'bi-calendar-event',
  },
];

/** Cuántas solicitudes pendientes se consultan para mostrar la lista "Requiere tu atención". */
const PENDING_REQUESTS_FETCH_SIZE = 20;
/** Cuántas solicitudes pendientes se muestran en "Requiere tu atención". */
const PENDING_REQUESTS_DISPLAY_SIZE = 5;
/** Tamaño de cada página al paginar los eventos de la semana (ver `getFullWeekEvents`). */
const WEEK_EVENTS_FETCH_SIZE = 50;
/** Resguardo ante una respuesta inconsistente del backend: nunca se pide más de estas páginas. */
const MAX_WEEK_EVENTS_FETCH_PAGES = 20;
/** Cuántos próximos eventos se muestran en "Próximos eventos". */
const UPCOMING_EVENTS_DISPLAY_SIZE = 4;

const EMPTY_CHECKLIST_PAGE: ChecklistPage = {
  content: [],
  page: { number: 0, size: 0, totalElements: 0, totalPages: 0 },
};

const EMPTY_HR_REQUEST_PAGE: HrRequestPage = {
  content: [],
  page: { number: 0, size: 0, totalElements: 0, totalPages: 0 },
};

const EMPTY_EVENT_PAGE: EventPage = {
  content: [],
  page: { number: 0, size: 0, totalElements: 0, totalPages: 0 },
};

function startOfWeek(date: Date): Date {
  return startOfDay(addDays(date, -date.getDay()));
}

function endOfWeek(date: Date): Date {
  return endOfDay(addDays(startOfWeek(date), 6));
}

function isSameDay(first: Date, second: Date): boolean {
  return (
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate()
  );
}

/** "Siguiente: hoy a las 09:00", "...: mañana a las...", o el día de la semana. */
function formatNextEventHint(event: PigcoEvent, now: Date): string {
  const start = new Date(event.startDate);
  const time = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit' }).format(
    start,
  );

  if (isSameDay(start, now)) {
    return `Siguiente: hoy a las ${time}`;
  }

  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

  if (isSameDay(start, tomorrow)) {
    return `Siguiente: mañana a las ${time}`;
  }

  const weekday = new Intl.DateTimeFormat('es-MX', { weekday: 'long' }).format(start);

  return `Siguiente: ${weekday} a las ${time}`;
}

@Injectable({
  providedIn: 'root',
})
export class DashboardService {
  private readonly employeesService = inject(EmployeesService);
  private readonly onboardingService = inject(OnboardingService);
  private readonly hrRequestsService = inject(HrRequestsService);
  private readonly eventsService = inject(EventsService);
  private readonly knowledgeBaseService = inject(KnowledgeBaseService);
  private readonly authService = inject(AuthService);
  private readonly clock = inject(Clock);

  getDashboardData(): Observable<DashboardData> {
    // GET /employees exige Capital Humano (CCHH) (@HumanCapitalOnly):
    // para otros roles respondería 403, así que el resumen omite su cifra.
    const canViewEmployees = this.canViewEmployees();
    const now = this.clock.now();
    const weekStart = startOfWeek(now);
    const weekEnd = endOfWeek(now);

    return forkJoin({
      employees: canViewEmployees
        ? this.employeesService.getEmployees().pipe(catchError(() => of(null)))
        : of(null),

      onboarding: this.onboardingService.getChecklists().pipe(
        map((page) => ({ page, failed: false })),
        catchError(() => of({ page: EMPTY_CHECKLIST_PAGE, failed: true })),
      ),

      pendingRequests: this.hrRequestsService
        .getRequests({ size: PENDING_REQUESTS_FETCH_SIZE, status: 'PENDING' })
        .pipe(catchError(() => of(EMPTY_HR_REQUEST_PAGE))),

      weekEvents: this.getFullWeekEvents(weekStart, weekEnd).pipe(
        catchError(() => of(EMPTY_EVENT_PAGE)),
      ),

      // Solo se usa el total: basta con pedir una página mínima.
      documents: this.knowledgeBaseService.getDocuments({ size: 1 }),
    }).pipe(
      switchMap((joined) =>
        this.resolveOldestPendingRequest(joined.pendingRequests).pipe(
          map((oldestPendingRequest) => ({ ...joined, oldestPendingRequest })),
        ),
      ),
      map(
        ({
          employees,
          onboarding,
          pendingRequests,
          oldestPendingRequest,
          weekEvents,
          documents,
        }): DashboardData => {
          const employeesStat: DashboardStat | null = employees
            ? {
                id: 'employees',
                title: 'Empleados',
                value: employees.page.totalElements,
                description: 'Personal registrado',
                icon: 'bi-people',
                // No representa algo pendiente, así que siempre va en verde.
                color: 'success',
                route: '/employees',
              }
            : null;

          const requestsHint = oldestPendingRequest
            ? `La más antigua ${formatRelativeTime(oldestPendingRequest.createdAt, now.getTime())}`
            : 'Por revisar';

          const upcomingEvents = weekEvents.content
            .filter((event) => Date.parse(event.startDate) >= now.getTime())
            .sort((first, second) => Date.parse(first.startDate) - Date.parse(second.startDate));

          const eventsHint = upcomingEvents.length
            ? formatNextEventHint(upcomingEvents[0], now)
            : 'Próximas actividades';

          const todayEventsCount = weekEvents.content.filter((event) =>
            isSameDay(new Date(event.startDate), now),
          ).length;

          const onboardingInProgress = onboarding.failed
            ? 0
            : onboarding.page.content.filter((checklist) => checklist.status === 'IN_PROGRESS')
                .length;
          const pendingRequestsCount = pendingRequests.page.totalElements;

          return {
            stats: [
              ...(employeesStat ? [employeesStat] : []),
              onboarding.failed
                ? {
                    id: 'onboarding',
                    title: 'Incorporaciones',
                    value: '—',
                    description: 'No se pudo cargar',
                    icon: 'bi-clipboard-check',
                    color: 'warning',
                    route: '/onboarding',
                  }
                : {
                    id: 'onboarding',
                    title: 'Incorporaciones',
                    value: onboardingInProgress,
                    description: 'Procesos en curso',
                    icon: 'bi-clipboard-check',
                    // Verde cuando no hay ninguna incorporación en curso.
                    color: onboardingInProgress > 0 ? 'primary' : 'success',
                    route: '/onboarding',
                  },
              {
                id: 'knowledge-base',
                title: 'Base de conocimiento',
                value: documents.page.totalElements,
                description: 'Documentos disponibles',
                icon: 'bi-folder2-open',
                // No representa algo pendiente, así que siempre va en verde.
                color: 'success',
                route: '/knowledge-base',
              },
              {
                id: 'requests',
                title: 'Solicitudes pendientes',
                value: pendingRequestsCount,
                description: requestsHint,
                icon: 'bi-file-earmark-text',
                // Verde cuando no hay ninguna solicitud pendiente.
                color: pendingRequestsCount > 0 ? 'warning' : 'success',
                route: '/hr-requests',
              },
              {
                id: 'events',
                title: 'Eventos',
                value: weekEvents.page.totalElements,
                description: eventsHint,
                icon: 'bi-calendar-event',
                color: 'success',
                route: '/events',
              },
            ],
            activities: DASHBOARD_ACTIVITIES,
            pendingRequests: pendingRequests.content.slice(0, PENDING_REQUESTS_DISPLAY_SIZE),
            pendingRequestsTotal: pendingRequests.page.totalElements,
            upcomingEvents: upcomingEvents.slice(0, UPCOMING_EVENTS_DISPLAY_SIZE),
            upcomingEventsThisWeekCount: weekEvents.page.totalElements,
            todayEventsCount,
          };
        },
      ),
    );
  }

  private canViewEmployees(): boolean {
    const role = this.authService.getCurrentUser()?.role;

    return role === 'HUMAN_CAPITAL';
  }

  /**
   * Si `pendingRequests` ya trae todas las solicitudes pendientes (no hay más
   * páginas), la más antigua ya está en esa lista (el servicio la devuelve
   * ordenada de la más nueva a la más antigua) y no hace falta una segunda
   * llamada. Solo se consulta aparte cuando hay más pendientes de las que se
   * pidieron, caso en el que sí se depende del orden ASC del backend.
   */
  private resolveOldestPendingRequest(
    pendingRequests: HrRequestPage,
  ): Observable<HrRequest | undefined> {
    if (pendingRequests.page.totalElements <= pendingRequests.content.length) {
      return of(pendingRequests.content.at(-1));
    }

    return this.hrRequestsService
      .getRequests({ size: 1, status: 'PENDING', sortDirection: 'ASC' })
      .pipe(
        map((page) => page.content[0]),
        catchError(() => of(undefined)),
      );
  }

  /**
   * Trae los eventos de la semana paginando (tamaño fijo `WEEK_EVENTS_FETCH_SIZE`)
   * en vez de pedirlos todos en una sola llamada, para que "hoy" y "siguiente" no
   * se calculen sobre un recorte aunque la semana tenga muchos eventos.
   */
  private getFullWeekEvents(start: Date, end: Date): Observable<EventPage> {
    const filters = { startDate: start.toISOString(), endDate: end.toISOString() };
    const fetchPage = (pageNumber: number): Observable<EventPage> =>
      this.eventsService.getEvents({ ...filters, page: pageNumber, size: WEEK_EVENTS_FETCH_SIZE });

    return fetchPage(0).pipe(
      expand((page, index) =>
        index + 1 < MAX_WEEK_EVENTS_FETCH_PAGES &&
        page.page.totalElements > (index + 1) * WEEK_EVENTS_FETCH_SIZE
          ? fetchPage(index + 1)
          : EMPTY,
      ),
      reduce((accumulated, page) => ({
        ...page,
        content: [...accumulated.content, ...page.content],
      })),
    );
  }
}
