import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService, type AuthUser } from '@core/auth/auth.service';
import { EmployeesService } from '@features/employees/services/employees.service';
import type { UserRole } from '@features/employees/models/employee.model';
import type { HrRequest } from '@features/hr-requests/models/hr-request.model';
import { HrRequestsService } from '@features/hr-requests/services/hr-requests.service';
import type { PigcoEvent } from '@features/events/models/event.model';
import { EventsService } from '@features/events/services/events.service';
import { KnowledgeBaseService } from '@features/knowledge-base/services/knowledge-base.service';
import { OnboardingService } from '@features/onboarding/services/onboarding.service';
import { Home } from './home';

/** `getRequestPeriodLabel` es protegido; se expone así solo para la prueba. */
function getRequestPeriodLabel(component: Home, request: HrRequest): string {
  return (
    component as unknown as { getRequestPeriodLabel: (request: HrRequest) => string }
  ).getRequestPeriodLabel(request);
}

function createUser(role: UserRole, fullName = 'Laura Gutiérrez'): AuthUser {
  return {
    fullName,
    email: 'laura.gutierrez@pigco.com',
    role,
    mustChangePassword: false,
  };
}

const PENDING_REQUESTS: HrRequest[] = [
  {
    id: 'request-1',
    type: 'VACATION',
    status: 'PENDING',
    description: 'Vacaciones de fin de año',
    startDate: '2026-12-03',
    endDate: '2026-12-10',
    createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    employee: {
      id: 'employee-1',
      fullName: 'Ana López',
      email: 'ana.lopez@pigco.com',
      role: 'COLLABORATOR',
    },
  },
];

const UPCOMING_EVENTS: PigcoEvent[] = [
  {
    id: 'event-1',
    title: 'Capacitación de seguridad',
    startDate: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    endDate: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
    createdBy: {
      id: 'user-1',
      fullName: 'Capital Humano',
      email: 'cchh@pigco.com',
      role: 'HUMAN_CAPITAL',
      mustChangePassword: false,
    },
    location: 'Sala 2',
  },
  {
    id: 'event-2',
    title: 'Revisión de metas',
    startDate: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
    endDate: new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString(),
    createdBy: {
      id: 'user-1',
      fullName: 'Capital Humano',
      email: 'cchh@pigco.com',
      role: 'HUMAN_CAPITAL',
      mustChangePassword: false,
    },
    meetingUrl: 'https://meet.google.com/abc-defg-hij',
  },
];

describe('Home', () => {
  let component: Home;
  let fixture: ComponentFixture<Home>;
  let element: HTMLElement;

  const createHome = async (role: UserRole, fullName?: string): Promise<void> => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [
        provideRouter([]),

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
            getChecklists: () =>
              of({
                content: [{ status: 'IN_PROGRESS' }, { status: 'COMPLETED' }],
                page: { number: 0, size: 100, totalElements: 2, totalPages: 1 },
              }),
          },
        },
        {
          provide: HrRequestsService,
          useValue: {
            canDecide: () => role === 'HUMAN_CAPITAL',
            getRequests: () =>
              of({
                content: PENDING_REQUESTS,
                page: { number: 0, size: 20, totalElements: 3, totalPages: 1 },
              }),
          },
        },
        {
          provide: EventsService,
          useValue: {
            getEvents: () =>
              of({
                content: UPCOMING_EVENTS,
                page: { number: 0, size: 50, totalElements: 2, totalPages: 1 },
              }),
          },
        },
        {
          provide: KnowledgeBaseService,
          useValue: {
            getDocuments: () =>
              of({
                content: [],
                page: { number: 0, size: 1, totalElements: 12, totalPages: 12 },
              }),
          },
        },
        { provide: AuthService, useValue: { getCurrentUser: () => createUser(role, fullName) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Home);
    component = fixture.componentInstance;
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  };

  it('should create', async () => {
    await createHome('HUMAN_CAPITAL');

    expect(component).toBeTruthy();
  });

  it('carga las cifras del resumen en la señal dashboardData', async () => {
    await createHome('HUMAN_CAPITAL');

    expect(component.loadError()).toBe('');
    expect(component.dashboardData()?.stats).toHaveLength(5);
  });

  it('carga el resumen sin la cifra de Empleados para un colaborador', async () => {
    await createHome('COLLABORATOR');

    expect(component.loadError()).toBe('');
    expect(component.dashboardData()?.stats).toHaveLength(4);
    expect(component.dashboardData()?.stats.some((stat) => stat.id === 'employees')).toBe(false);
    expect(element.textContent).not.toContain('Consulta el directorio del personal.');
  });

  it('muestra los dos primeros nombres en el saludo, nunca el correo', async () => {
    await createHome('HUMAN_CAPITAL', 'Marisol García López');

    const welcome = element.querySelector('h2')?.textContent ?? '';

    expect(welcome).toContain('¡Bienvenido, Marisol García!');
    expect(welcome).not.toContain('@');
    expect(welcome).not.toContain('laura.gutierrez@pigco.com');
  });

  it('muestra ambos nombres cuando el almacenado tiene dos palabras', async () => {
    await createHome('COLLABORATOR', 'Laura Gutiérrez');

    expect(element.querySelector('h2')?.textContent).toContain('¡Bienvenido, Laura Gutiérrez!');
  });

  it('muestra el nombre almacenado cuando es una sola palabra', async () => {
    await createHome('COLLABORATOR', 'Marisol');

    expect(element.querySelector('h2')?.textContent).toContain('¡Bienvenido, Marisol!');
  });

  describe('requiere tu atención', () => {
    it('muestra las solicitudes pendientes con nombre, periodo y tiempo relativo', async () => {
      await createHome('HUMAN_CAPITAL');

      expect(element.textContent).toContain('Ana López');
      expect(element.textContent).toContain('Vacaciones');
      expect(element.textContent).toContain('hace 2 horas');
    });

    it('no calcula una duración cuando alguna fecha viene incompleta', async () => {
      await createHome('HUMAN_CAPITAL');

      const invalidRequest: HrRequest = {
        ...PENDING_REQUESTS[0],
        endDate: '',
      };

      expect(getRequestPeriodLabel(component, invalidRequest)).not.toContain('día');
    });

    it('no calcula una duración cuando la fecha de fin es anterior a la de inicio', async () => {
      await createHome('HUMAN_CAPITAL');

      const invalidRequest: HrRequest = {
        ...PENDING_REQUESTS[0],
        startDate: '2026-12-10',
        endDate: '2026-12-03',
      };

      expect(getRequestPeriodLabel(component, invalidRequest)).not.toContain('día');
    });

    it('muestra el enlace para ver todas las solicitudes pendientes', async () => {
      await createHome('HUMAN_CAPITAL');

      const link = Array.from(element.querySelectorAll('a')).find((anchor) =>
        anchor.textContent?.includes('Ver las 3 solicitudes'),
      );

      expect(
        link?.getAttribute('ng-reflect-router-link') ?? link?.getAttribute('href'),
      ).toBeTruthy();
    });

    it('cada solicitud pendiente enlaza a la pantalla de Solicitudes', async () => {
      await createHome('HUMAN_CAPITAL');

      const requestLink = Array.from(element.querySelectorAll('a')).find((anchor) =>
        anchor.textContent?.includes('Ana López'),
      );

      expect(
        requestLink?.getAttribute('ng-reflect-router-link') ?? requestLink?.getAttribute('href'),
      ).toBe('/hr-requests');
    });

    it('no muestra botones de aprobar/rechazar en Inicio', async () => {
      await createHome('HUMAN_CAPITAL');

      const buttons = Array.from(element.querySelectorAll('button')).map((button) =>
        button.textContent?.trim(),
      );

      expect(buttons).not.toContain('Aprobar');
      expect(buttons).not.toContain('Rechazar');
    });
  });

  describe('próximos eventos', () => {
    it('muestra los eventos de la semana con horario y lugar', async () => {
      await createHome('HUMAN_CAPITAL');

      expect(element.textContent).toContain('Capacitación de seguridad');
      expect(element.textContent).toContain('Sala 2');
    });

    it('muestra "Unirse" solo cuando el evento tiene liga de videollamada', async () => {
      await createHome('HUMAN_CAPITAL');

      const joinLinks = Array.from(element.querySelectorAll('a')).filter((anchor) =>
        anchor.textContent?.includes('Unirse'),
      );

      expect(joinLinks).toHaveLength(1);
      expect(joinLinks[0].getAttribute('href')).toBe('https://meet.google.com/abc-defg-hij');
    });
  });
});
