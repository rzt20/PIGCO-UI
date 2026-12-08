import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AuthService, type AuthUser } from '@core/auth/auth.service';
import { EmployeesService } from '@features/employees/services/employees.service';
import type { UserRole } from '@features/employees/models/employee.model';
import { EventsService } from '@features/events/services/events.service';
import type { EventFilters, PigcoEvent } from '@features/events/models/event.model';
import { HrRequestsService } from '@features/hr-requests/services/hr-requests.service';
import type { HrRequest, HrRequestFilters } from '@features/hr-requests/models/hr-request.model';
import { KnowledgeBaseService } from '@features/knowledge-base/services/knowledge-base.service';
import { OnboardingService } from '@features/onboarding/services/onboarding.service';
import { Clock } from '@shared/clock';
import { DASHBOARD_ACTIVITIES, DashboardService } from './dashboard.service';

const PENDING_REQUESTS = 3;
/** Fecha fija para las pruebas: evita que dependan del día real de ejecución. */
const TODAY = new Date(2026, 10, 20);
const fakeClock: Clock = { now: () => TODAY };

function mockPendingRequest(createdAt: string): HrRequest {
  return {
    id: createdAt,
    type: 'VACATION',
    status: 'PENDING',
    description: '',
    startDate: '2026-11-04',
    endDate: '2026-11-05',
    createdAt,
  };
}

function mockEvent(startDate: string): PigcoEvent {
  return {
    id: startDate,
    title: 'Evento',
    startDate,
    endDate: startDate,
    createdBy: {
      id: 'a1b2c3d4-0000-4000-8000-000000000000',
      fullName: 'Laura Gutiérrez',
      email: 'laura.gutierrez@pigco.com',
      role: 'HUMAN_CAPITAL',
      mustChangePassword: false,
    },
  };
}

const DOCUMENTS_TOTAL = 7;
/** Procesos de incorporación en curso en el mock por defecto de `OnboardingService`. */
const ONBOARDING_IN_PROGRESS = 1;

interface ServiceOverrides {
  onboardingFails?: boolean;
  onboardingInProgress?: number;
  pendingRequests?: { content: HrRequest[]; totalElements: number };
  /** La más antigua real, independiente de lo que traiga `pendingRequests`. */
  oldestPendingRequest?: HrRequest;
  /** Todos los eventos de la semana, por si exceden lo que trae la primera página. */
  weekEvents?: PigcoEvent[];
  documentsTotal?: number;
}

function createService(role: UserRole, overrides: ServiceOverrides = {}): DashboardService {
  const user: AuthUser = {
    fullName: 'Laura Gutiérrez',
    email: 'laura.gutierrez@pigco.com',
    role,
    mustChangePassword: false,
  };

  const pendingContent = overrides.pendingRequests?.content ?? [];
  const pendingTotal = overrides.pendingRequests?.totalElements ?? PENDING_REQUESTS;
  const oldestPendingRequest = overrides.oldestPendingRequest;
  const weekEvents = overrides.weekEvents;
  const onboardingInProgress = overrides.onboardingInProgress ?? ONBOARDING_IN_PROGRESS;
  const documentsTotal = overrides.documentsTotal ?? DOCUMENTS_TOTAL;

  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: EmployeesService,
        useValue: {
          getEmployees: () =>
            of({
              content: [],
              page: { number: 0, size: 100, totalElements: 48, totalPages: 1 },
            }),
        },
      },
      {
        provide: OnboardingService,
        useValue: {
          getChecklists: () => {
            if (overrides.onboardingFails) {
              return throwError(() => new HttpErrorResponse({ status: 404 }));
            }

            const content = [
              ...Array.from({ length: onboardingInProgress }, () => ({ status: 'IN_PROGRESS' })),
              { status: 'COMPLETED' },
            ];

            return of({
              content,
              page: { number: 0, size: 100, totalElements: content.length, totalPages: 1 },
            });
          },
        },
      },
      {
        provide: HrRequestsService,
        useValue: {
          getRequests: vi.fn((filters: HrRequestFilters = {}) => {
            if (filters.sortDirection === 'ASC') {
              return of({
                content: oldestPendingRequest ? [oldestPendingRequest] : [],
                page: {
                  number: 0,
                  size: 1,
                  totalElements: pendingTotal,
                  totalPages: pendingTotal > 0 ? pendingTotal : 0,
                },
              });
            }

            return of({
              content: pendingContent,
              page: {
                number: 0,
                size: 20,
                totalElements: pendingTotal,
                totalPages: Math.ceil(pendingTotal / 20),
              },
            });
          }),
        },
      },
      {
        provide: EventsService,
        useValue: {
          getEvents: vi.fn((filters: EventFilters = {}) => {
            if (!weekEvents) {
              return of({
                content: [],
                page: { number: 0, size: 1, totalElements: 5, totalPages: 5 },
              });
            }

            const size = filters.size ?? weekEvents.length;

            return of({
              content: weekEvents.slice(0, size),
              page: {
                number: 0,
                size,
                totalElements: weekEvents.length,
                totalPages: Math.ceil(weekEvents.length / size),
              },
            });
          }),
        },
      },
      {
        provide: KnowledgeBaseService,
        useValue: {
          getDocuments: () =>
            of({
              content: [],
              page: {
                number: 0,
                size: 1,
                totalElements: documentsTotal,
                totalPages: documentsTotal,
              },
            }),
        },
      },
      { provide: AuthService, useValue: { getCurrentUser: () => user } },
      { provide: Clock, useValue: fakeClock },
    ],
  });

  return TestBed.inject(DashboardService);
}

describe('DashboardService', () => {
  let service: DashboardService;

  describe('con acceso a Empleados (Capital Humano (CCHH))', () => {
    beforeEach(() => {
      service = createService('HUMAN_CAPITAL');
    });

    it('obtiene las cifras del resumen desde los servicios', async () => {
      const data = await firstValueFrom(service.getDashboardData());

      const value = (id: string): number | string =>
        data.stats.find((stat) => stat.id === id)?.value ?? -1;

      expect(value('employees')).toBe(48);
      expect(value('onboarding')).toBe(ONBOARDING_IN_PROGRESS);
      expect(value('knowledge-base')).toBe(DOCUMENTS_TOTAL);
      expect(value('requests')).toBe(PENDING_REQUESTS);
      expect(value('events')).toBe(5);
    });

    it('conserva la actividad reciente del contenido estático', async () => {
      const data = await firstValueFrom(service.getDashboardData());

      expect(data.activities).toEqual(DASHBOARD_ACTIVITIES);
    });

    it('Empleados y Base de conocimiento siempre se muestran en verde', async () => {
      const data = await firstValueFrom(service.getDashboardData());

      const color = (id: string): string | undefined =>
        data.stats.find((stat) => stat.id === id)?.color;

      expect(color('employees')).toBe('success');
      expect(color('knowledge-base')).toBe('success');
    });

    it('Incorporaciones se muestra en verde solo cuando no hay ninguna en curso', async () => {
      const withNone = await firstValueFrom(
        createService('HUMAN_CAPITAL', { onboardingInProgress: 0 }).getDashboardData(),
      );
      const withSome = await firstValueFrom(
        createService('HUMAN_CAPITAL', { onboardingInProgress: 2 }).getDashboardData(),
      );

      const color = (data: typeof withNone, id: string): string | undefined =>
        data.stats.find((stat) => stat.id === id)?.color;

      expect(color(withNone, 'onboarding')).toBe('success');
      expect(color(withSome, 'onboarding')).not.toBe('success');
    });

    it('Solicitudes pendientes se muestra en verde solo cuando no hay ninguna pendiente', async () => {
      const withNone = await firstValueFrom(
        createService('HUMAN_CAPITAL', {
          pendingRequests: { content: [], totalElements: 0 },
        }).getDashboardData(),
      );
      const withSome = await firstValueFrom(service.getDashboardData());

      const color = (data: typeof withNone, id: string): string | undefined =>
        data.stats.find((stat) => stat.id === id)?.color;

      expect(color(withNone, 'requests')).toBe('success');
      expect(color(withSome, 'requests')).not.toBe('success');
    });

    it('distingue un error del backend de onboarding de "sin incorporaciones en curso"', async () => {
      service = createService('HUMAN_CAPITAL', { onboardingFails: true });

      const data = await firstValueFrom(service.getDashboardData());
      const onboarding = data.stats.find((stat) => stat.id === 'onboarding');

      // Un 0 real (sin incorporaciones en curso) no debe confundirse con un error del servicio.
      expect(onboarding?.value).toBe('—');
      expect(onboarding?.description).toBe('No se pudo cargar');
    });

    it('muestra "Por revisar" si no hay ninguna solicitud pendiente', async () => {
      service = createService('HUMAN_CAPITAL', {
        pendingRequests: { content: [], totalElements: 0 },
      });

      const data = await firstValueFrom(service.getDashboardData());
      const requests = data.stats.find((stat) => stat.id === 'requests');

      expect(requests?.description).toBe('Por revisar');
    });

    it('muestra la solicitud más antigua real aunque haya más de las que se listan', async () => {
      service = createService('HUMAN_CAPITAL', {
        pendingRequests: {
          content: [mockPendingRequest('2026-11-20T00:00:00Z')],
          totalElements: 25,
        },
        oldestPendingRequest: mockPendingRequest('2026-01-01T00:00:00Z'),
      });

      const data = await firstValueFrom(service.getDashboardData());
      const requests = data.stats.find((stat) => stat.id === 'requests');

      expect(requests?.description).toContain('La más antigua');
    });

    it('no hace una segunda petición de la más antigua si ya está en la primera página', async () => {
      service = createService('HUMAN_CAPITAL', {
        pendingRequests: {
          content: [mockPendingRequest('2026-11-20T00:00:00Z')],
          totalElements: 1,
        },
      });

      await firstValueFrom(service.getDashboardData());

      const hrRequestsService = TestBed.inject(HrRequestsService);

      expect(hrRequestsService.getRequests).toHaveBeenCalledTimes(1);
    });

    it('mantiene el resumen si el backend de solicitudes no está disponible', async () => {
      service = createService('HUMAN_CAPITAL');
      const hrRequestsService = TestBed.inject(HrRequestsService);

      (hrRequestsService.getRequests as ReturnType<typeof vi.fn>).mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 500 })),
      );

      const data = await firstValueFrom(service.getDashboardData());
      const requests = data.stats.find((stat) => stat.id === 'requests');

      expect(requests?.value).toBe(0);
      expect(requests?.description).toBe('Por revisar');
    });

    it('trae todos los eventos de la semana si la primera página no los cubre', async () => {
      const allEvents = Array.from({ length: 55 }, (unused, index) =>
        mockEvent(`2026-11-2${index % 2}T10:00:00Z`),
      );

      service = createService('HUMAN_CAPITAL', { weekEvents: allEvents });

      const data = await firstValueFrom(service.getDashboardData());
      const eventsService = TestBed.inject(EventsService);

      expect(data.upcomingEventsThisWeekCount).toBe(55);
      expect(eventsService.getEvents).toHaveBeenCalledTimes(2);
    });
  });

  describe('sin acceso a Empleados (Colaborador)', () => {
    beforeEach(() => {
      service = createService('COLLABORATOR');
    });

    it('omite la cifra de Empleados', async () => {
      const data = await firstValueFrom(service.getDashboardData());

      expect(data.stats.some((stat) => stat.id === 'employees')).toBe(false);
      expect(data.activities).toEqual(DASHBOARD_ACTIVITIES);
    });
  });
});
