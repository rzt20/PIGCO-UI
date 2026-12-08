import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import type { Observable } from 'rxjs';
import { AuthService, type AuthUser } from '@core/auth/auth.service';
import type { Employee } from '@features/employees/models/employee.model';
import { EmployeesService } from '@features/employees/services/employees.service';
import type {
  EventFilters,
  EventPage,
  EventRequest,
  EventUser,
  PigcoEvent,
} from '@features/events/models/event.model';
import { EventsService } from '@features/events/services/events.service';
import type {
  GoogleCalendarAuthorizationUrl,
  GoogleCalendarEvent,
  GoogleCalendarEventsResponse,
  GoogleCalendarStatus,
} from '@features/google-calendar/models/google-calendar.model';
import { GoogleCalendarService } from '@features/google-calendar/services/google-calendar.service';
import { Events } from './events';

const EMPLOYEES: Employee[] = [
  {
    id: 'emp-1',
    fullName: 'Ana Martínez López',
    email: 'ana.martinez@pigco.com',
    role: 'COLLABORATOR',
  },
  {
    id: 'emp-2',
    fullName: 'Jorge Hernández Cruz',
    email: 'jorge.hernandez@pigco.com',
    role: 'COLLABORATOR',
  },
  {
    id: 'emp-3',
    fullName: 'Inactivo Pérez',
    email: 'inactivo@pigco.com',
    role: 'COLLABORATOR',
    active: false,
  },
];

/** Reuniones en las que participa Ana (el backend solo se las muestra a ella). */
const ANA_EVENT_IDS = ['event-1', 'event-2', 'event-4', 'event-5', 'event-6', 'event-7', 'event-8'];

const LAURA_RH: EventUser = {
  id: 'user-rh',
  fullName: 'Laura Gutiérrez Mendoza',
  email: 'laura.gutierrez@pigco.com',
  role: 'HUMAN_CAPITAL',
  mustChangePassword: false,
};

const ROBERTO_RH: EventUser = {
  id: 'user-rh-2',
  fullName: 'Roberto Salinas Ortega',
  email: 'roberto.salinas@pigco.com',
  role: 'HUMAN_CAPITAL',
  mustChangePassword: false,
};

/** Datos de prueba de la página. No se usan en la aplicación. */
const EVENTS: PigcoEvent[] = [
  {
    id: 'event-1',
    title: 'Taller de comunicación efectiva',
    description: 'Taller práctico para mejorar la comunicación entre equipos.',
    location: 'Sala de capacitación, piso 3',
    startDate: '2026-10-23T15:00:00Z',
    endDate: '2026-10-23T19:00:00Z',
    createdBy: LAURA_RH,
  },
  {
    id: 'event-2',
    title: 'Convivio de Día de Muertos',
    description: 'Concurso de altares y convivio con pan de muerto.',
    location: 'Terraza principal',
    startDate: '2026-10-30T17:00:00Z',
    endDate: '2026-10-30T20:00:00Z',
    createdBy: LAURA_RH,
  },
  {
    id: 'event-3',
    title: 'Reunión trimestral de resultados',
    description: 'Presentación de resultados del tercer trimestre.',
    location: 'Auditorio',
    startDate: '2026-11-03T16:00:00Z',
    endDate: '2026-11-03T18:00:00Z',
    createdBy: ROBERTO_RH,
  },
  {
    id: 'event-4',
    title: 'Capacitación en seguridad de la información',
    description: 'Buenas prácticas para el manejo de contraseñas y datos de clientes.',
    location: 'Sala de capacitación, piso 3',
    startDate: '2026-11-12T15:00:00Z',
    endDate: '2026-11-12T17:00:00Z',
    createdBy: ROBERTO_RH,
  },
  {
    id: 'event-5',
    title: 'Día inhábil por la Revolución Mexicana',
    description: 'Las oficinas permanecerán cerradas.',
    startDate: '2026-11-16T06:00:00Z',
    endDate: '2026-11-17T05:59:00Z',
    createdBy: LAURA_RH,
  },
  {
    id: 'event-6',
    title: 'Jornada de donación de sangre',
    description: 'En colaboración con el banco de sangre local.',
    location: 'Consultorio médico, planta baja',
    startDate: '2026-11-25T15:00:00Z',
    endDate: '2026-11-25T21:00:00Z',
    createdBy: LAURA_RH,
  },
  {
    id: 'event-7',
    title: 'Posada navideña PIGCO',
    description: 'Cena, intercambio de regalos y música en vivo.',
    location: 'Salón Los Arcos',
    startDate: '2026-12-11T01:00:00Z',
    endDate: '2026-12-11T06:00:00Z',
    createdBy: LAURA_RH,
  },
  {
    id: 'event-8',
    title: 'Comida de fin de año',
    description: 'Comida de cierre de año con toda la organización.',
    location: 'Restaurante La Hacienda',
    startDate: '2026-12-18T19:00:00Z',
    endDate: '2026-12-18T23:00:00Z',
    createdBy: ROBERTO_RH,
  },
  {
    id: 'event-9',
    title: 'Planeación estratégica 2027',
    description: 'Sesión de trabajo con la dirección y líderes de área.',
    startDate: '2027-01-12T15:00:00Z',
    endDate: '2027-01-13T23:00:00Z',
    createdBy: ROBERTO_RH,
  },
];

for (const event of EVENTS) {
  if (ANA_EVENT_IDS.includes(event.id)) {
    event.participantIds = ['emp-1', 'emp-2'];
  }
}

/**
 * Doble del servicio HTTP. Reproduce el filtrado por fechas que hace
 * el backend, para que la página se pruebe sin depender del servidor.
 */
class FakeEventsService {
  private events: PigcoEvent[];

  readonly getEventsCalls: EventFilters[] = [];

  constructor(
    events: PigcoEvent[],
    private readonly canManage: boolean,
    private readonly collaboratorEmail?: string,
  ) {
    this.events = structuredClone(events);
  }

  canManageEvents(): boolean {
    return this.canManage;
  }

  getEvents(filters: EventFilters = {}): Observable<EventPage> {
    this.getEventsCalls.push(filters);

    const size = filters.size ?? 10;
    const page = filters.page ?? 0;
    const start = filters.startDate ? Date.parse(filters.startDate) : null;
    const end = filters.endDate ? Date.parse(filters.endDate) : null;

    const filtered = this.visibleEvents()
      .filter((event) => start === null || Date.parse(event.startDate) >= start)
      .filter((event) => end === null || Date.parse(event.endDate) <= end);

    return of({
      content: filtered.slice(page * size, page * size + size),
      page: {
        number: page,
        size,
        totalElements: filtered.length,
        totalPages: Math.ceil(filtered.length / size),
      },
    });
  }

  getEventById(eventId: string): Observable<PigcoEvent> {
    const event = this.visibleEvents().find((item) => item.id === eventId);

    if (!event) {
      return throwError(() => new HttpErrorResponse({ status: 404 }));
    }

    return of(structuredClone(event));
  }

  createEvent(body: EventRequest): Observable<PigcoEvent> {
    const created: PigcoEvent = {
      id: `event-${this.events.length + 1}`,
      title: body.title,
      startDate: body.startDate,
      endDate: body.endDate,
      createdBy: LAURA_RH,
      ...(body.participantIds != null && { participantIds: body.participantIds }),
      ...(body.description !== undefined && { description: body.description }),
      ...(body.location !== undefined && { location: body.location }),
    };

    this.events = [created, ...this.events];

    return of(structuredClone(created));
  }

  updateEvent(eventId: string, body: EventRequest): Observable<PigcoEvent> {
    const index = this.events.findIndex((item) => item.id === eventId);
    const current = this.events[index];

    if (!current) {
      return throwError(() => new HttpErrorResponse({ status: 404 }));
    }

    const { participantIds, ...fields } = body;
    const updated: PigcoEvent = {
      ...current,
      ...fields,
      id: eventId,
      ...(participantIds != null && { participantIds }),
    };
    this.events[index] = updated;

    return of(structuredClone(updated));
  }

  cancelEvent(eventId: string): Observable<void> {
    this.events = this.events.filter((item) => item.id !== eventId);

    return of(undefined);
  }

  private visibleEvents(): PigcoEvent[] {
    if (!this.collaboratorEmail) {
      return this.events;
    }

    return this.events.filter((event) => event.participantIds?.includes('emp-1'));
  }
}

const DEFAULT_AUTHORIZATION_URL = 'https://accounts.google.com/o/oauth2/v2/auth?state=state-1';

/** Eventos que el backend devolvería como "solo de Google" (no creados desde PIGCO). */
const GOOGLE_EVENTS: GoogleCalendarEvent[] = [
  {
    id: 'google-1',
    title: 'Vista con cliente (Google)',
    startDate: '2026-11-05T18:00:00Z',
    endDate: '2026-11-05T19:00:00Z',
    description: 'Reunión externa importada de Google Calendar.',
    location: 'Google Meet',
    allDay: false,
    htmlLink: 'https://calendar.google.com/event?eid=google-1',
  },
  {
    id: 'google-2',
    title: 'Día de descanso (Google)',
    startDate: '2026-11-20T00:00:00Z',
    endDate: '2026-11-21T00:00:00Z',
    allDay: true,
  },
];

interface GoogleSetupOptions {
  status?: GoogleCalendarStatus;
  statusError?: boolean;
  callbackOutcome?: 'connected' | 'error';
  authorizationUrl?: string;
  authorizationError?: boolean;
  disconnectError?: boolean;
  events?: GoogleCalendarEvent[];
  eventsError?: boolean;
  /** Simula el flags `error` del backend: fallo remoto sin error HTTP. */
  eventsRemoteError?: boolean;
  /** Emite dos veces el mismo resultado OAuth para comprobar que no se reprocesa. */
  repeatCallback?: boolean;
}

class FakeGoogleCalendarService {
  private status: GoogleCalendarStatus;

  readonly redirects: string[] = [];
  readonly getEventsCalls: string[] = [];
  readonly getStatusCalls: number[] = [];

  constructor(private readonly options: GoogleSetupOptions = {}) {
    this.status = options.status ?? { connected: false };
  }

  getStatus(): Observable<GoogleCalendarStatus> {
    this.getStatusCalls.push(Date.now());

    if (this.options.statusError) {
      return throwError(() => new HttpErrorResponse({ status: 500 }));
    }

    return of(structuredClone(this.status));
  }

  getAuthorizationUrl(): Observable<GoogleCalendarAuthorizationUrl> {
    if (this.options.authorizationError) {
      return throwError(() => new HttpErrorResponse({ status: 500 }));
    }

    return of({
      authorizationUrl: this.options.authorizationUrl ?? DEFAULT_AUTHORIZATION_URL,
    });
  }

  getEvents(startDate: string, endDate: string): Observable<GoogleCalendarEventsResponse> {
    this.getEventsCalls.push(startDate);

    if (this.options.eventsError) {
      return throwError(() => new HttpErrorResponse({ status: 500 }));
    }

    if (this.options.eventsRemoteError) {
      return of({ connected: this.status.connected, error: true, events: [] });
    }

    const start = Date.parse(startDate);
    const end = Date.parse(endDate);
    const events = (this.options.events ?? []).filter((event) => {
      const eventStart = Date.parse(event.startDate);
      const eventEnd = Date.parse(event.endDate);

      return eventStart < end && eventEnd > start;
    });

    return of({ connected: this.status.connected, error: false, events });
  }

  disconnect(): Observable<void> {
    if (this.options.disconnectError) {
      return throwError(() => new HttpErrorResponse({ status: 500 }));
    }

    this.status = { connected: false };

    return of(undefined);
  }

  redirectToGoogle(url: string): void {
    this.redirects.push(url);
  }
}

class FakeRouter {
  readonly navigate = vi.fn().mockResolvedValue(true);
}

function googleDouble(): FakeGoogleCalendarService {
  return TestBed.inject(GoogleCalendarService) as unknown as FakeGoogleCalendarService;
}

function eventsDouble(): FakeEventsService {
  return TestBed.inject(EventsService) as unknown as FakeEventsService;
}

function routerDouble(): FakeRouter {
  return TestBed.inject(Router) as unknown as FakeRouter;
}

function setup(
  role: AuthUser['role'] = 'HUMAN_CAPITAL',
  email = 'laura.gutierrez@pigco.com',
  googleOptions: GoogleSetupOptions = {},
): ComponentFixture<Events> {
  const user: AuthUser = {
    fullName: 'Laura Gutiérrez',
    email,
    role,
    mustChangePassword: false,
  };

  const googleService = new FakeGoogleCalendarService(googleOptions);
  const router = new FakeRouter();
  const callbackParams = googleOptions.callbackOutcome
    ? { googleCalendar: googleOptions.callbackOutcome }
    : {};
  const callbackParamMap = convertToParamMap(callbackParams);
  const activatedRoute = {
    queryParamMap: googleOptions.repeatCallback
      ? of(callbackParamMap, callbackParamMap)
      : of(callbackParamMap),
    snapshot: { queryParamMap: callbackParamMap },
  };

  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [Events],
    providers: [
      { provide: AuthService, useValue: { getCurrentUser: () => user } },
      {
        provide: EventsService,
        useValue: new FakeEventsService(
          EVENTS,
          role !== 'COLLABORATOR',
          role === 'COLLABORATOR' ? email : undefined,
        ),
      },
      {
        provide: EmployeesService,
        useValue: {
          getEmployees: () =>
            of({
              content: EMPLOYEES,
              page: { number: 0, size: 100, totalElements: EMPLOYEES.length, totalPages: 1 },
            }),
        },
      },
      { provide: GoogleCalendarService, useValue: googleService },
      { provide: Router, useValue: router },
      { provide: ActivatedRoute, useValue: activatedRoute },
    ],
  });

  return TestBed.createComponent(Events);
}

function findButton(element: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(element.querySelectorAll('button')).find((button) =>
    button.textContent?.includes(text),
  );
}

function findEventChip(element: HTMLElement, title: string): HTMLButtonElement | undefined {
  return Array.from(element.querySelectorAll<HTMLButtonElement>('.calendar-event')).find((button) =>
    button.textContent?.includes(title),
  );
}

function findGoogleEventChip(element: HTMLElement, title: string): HTMLButtonElement | undefined {
  return Array.from(element.querySelectorAll<HTMLButtonElement>('.calendar-event-google')).find(
    (button) => button.textContent?.includes(title),
  );
}

function setValue(element: HTMLElement, selector: string, value: string): void {
  const control = element.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);

  if (control) {
    control.value = value;
    control.dispatchEvent(new Event('input'));
    control.dispatchEvent(new Event('blur'));
  }
}

function selectParticipant(element: HTMLElement, name: string): void {
  const option = Array.from(element.querySelectorAll<HTMLLabelElement>('.participant-option')).find(
    (label) => label.textContent?.includes(name),
  );

  option?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
}

async function goToMonth(
  fixture: ComponentFixture<Events>,
  element: HTMLElement,
  year: number,
  month: number,
): Promise<void> {
  const today = new Date();
  const current = new Date(today.getFullYear(), today.getMonth(), 1);
  const target = new Date(year, month, 1);
  const delta =
    (target.getFullYear() - current.getFullYear()) * 12 + target.getMonth() - current.getMonth();
  const selector =
    delta >= 0 ? 'button[aria-label="Mes siguiente"]' : 'button[aria-label="Mes anterior"]';

  for (let index = 0; index < Math.abs(delta); index++) {
    element.querySelector<HTMLButtonElement>(selector)?.click();
    await fixture.whenStable();
  }
}

describe('Events', () => {
  let fixture: ComponentFixture<Events>;
  let element: HTMLElement;

  beforeEach(async () => {
    fixture = setup();
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('muestra el calendario general con las acciones de gestión para Capital Humano (CCHH)', async () => {
    await goToMonth(fixture, element, 2026, 10);

    expect(element.textContent).toContain('Eventos');
    expect(element.textContent).toContain('Noviembre de 2026');
    expect(element.querySelectorAll('.calendar-day')).toHaveLength(42);
    expect(findButton(element, 'Nuevo evento')).toBeDefined();
    expect(findEventChip(element, 'Reunión trimestral de resultados')).toBeDefined();
  });

  it('navega entre meses con las flechas', async () => {
    await goToMonth(fixture, element, 2026, 10);

    element.querySelector<HTMLButtonElement>('button[aria-label="Mes siguiente"]')?.click();
    await fixture.whenStable();

    expect(element.textContent).toContain('Diciembre de 2026');
    expect(findEventChip(element, 'Posada navideña PIGCO')).toBeDefined();

    element.querySelector<HTMLButtonElement>('button[aria-label="Mes anterior"]')?.click();
    await fixture.whenStable();

    expect(element.textContent).toContain('Noviembre de 2026');
  });

  it('el colaborador solo ve sus reuniones y no tiene acciones de gestión', async () => {
    fixture = setup('COLLABORATOR', 'ana.martinez@pigco.com');
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    await goToMonth(fixture, element, 2026, 10);

    expect(element.textContent).toContain('Mi calendario');
    expect(findButton(element, 'Nuevo evento')).toBeUndefined();
    expect(findEventChip(element, 'Capacitación en seguridad de la información')).toBeDefined();
    expect(findEventChip(element, 'Reunión trimestral de resultados')).toBeUndefined();

    findEventChip(element, 'Capacitación en seguridad de la información')?.click();
    await fixture.whenStable();

    expect(element.textContent).toContain('Detalle del evento');
    expect(element.querySelector('.modal.show')).not.toBeNull();
    // El colaborador no consulta el directorio: solo ve el número de participantes.
    expect(element.textContent).toContain('2 participante(s).');
    expect(findButton(element, 'Editar')).toBeUndefined();
    expect(findButton(element, 'Cancelar reunión')).toBeUndefined();
  });

  it('muestra el estado vacío del colaborador en un mes sin reuniones', async () => {
    fixture = setup('COLLABORATOR', 'ana.martinez@pigco.com');
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    await goToMonth(fixture, element, 2027, 0);

    expect(element.textContent).toContain('No tienes reuniones programadas este mes');
    expect(findEventChip(element, 'Planeación estratégica 2027')).toBeUndefined();
  });

  it('muestra el detalle del evento', async () => {
    await goToMonth(fixture, element, 2026, 10);

    findEventChip(element, 'Jornada de donación de sangre')?.click();
    await fixture.whenStable();

    expect(element.textContent).toContain('Detalle del evento');
    expect(element.textContent).toContain('Ana Martínez López');
    expect(element.textContent).toContain('Jorge Hernández Cruz');
    expect(findButton(element, 'Editar')).toBeDefined();
    expect(findButton(element, 'Cancelar reunión')).toBeDefined();
  });

  it('no habilita el guardado hasta completar los datos obligatorios', async () => {
    findButton(element, 'Nuevo evento')?.click();
    await fixture.whenStable();

    expect(element.querySelector('.modal.show')).not.toBeNull();
    expect(element.querySelector('#event-form-title')?.textContent).toContain('Nuevo evento');
    expect(findButton(element, 'Crear evento')?.disabled).toBe(true);

    setValue(element, '#event-title', 'Reunión de equipo');
    setValue(element, '#event-start', '2026-12-02T10:00');
    setValue(element, '#event-end', '2026-12-02T11:00');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(findButton(element, 'Crear evento')?.disabled).toBe(false);
  });

  it('abre la edición en un modal encima del calendario', async () => {
    await goToMonth(fixture, element, 2026, 10);

    findEventChip(element, 'Jornada de donación de sangre')?.click();
    await fixture.whenStable();
    findButton(element, 'Editar')?.click();
    await fixture.whenStable();

    expect(element.querySelector('.modal.show #event-form-title')?.textContent).toContain(
      'Editar evento',
    );
    expect(element.querySelector('#event-title')).not.toBeNull();
  });

  it('asigna a cada reunión un color de la paleta PIGCO', async () => {
    await goToMonth(fixture, element, 2026, 10);

    const chip = findEventChip(element, 'Reunión trimestral de resultados');
    const colorClass = Array.from(chip?.classList ?? []).find((name) =>
      name.startsWith('event-color-'),
    );

    expect(colorClass).toBeDefined();

    chip?.click();
    await fixture.whenStable();

    const modal = element.querySelector('.modal.show .event-detail-modal');

    expect(Array.from(modal?.classList ?? [])).toContain(colorClass);
  });

  it('valida que el fin sea posterior al inicio', async () => {
    findButton(element, 'Nuevo evento')?.click();
    await fixture.whenStable();

    setValue(element, '#event-title', 'Reunión');
    setValue(element, '#event-description', 'Reunión general');
    setValue(element, '#event-start', '2026-12-02T10:00');
    setValue(element, '#event-end', '2026-12-02T09:00');
    await fixture.whenStable();

    findButton(element, 'Crear evento')?.click();
    await fixture.whenStable();

    expect(element.textContent).toContain('El fin del evento debe ser posterior al inicio.');
  });

  it('permite crear un evento sin descripción', async () => {
    findButton(element, 'Nuevo evento')?.click();
    await fixture.whenStable();

    setValue(element, '#event-title', 'Reunión sin descripción');
    setValue(element, '#event-start', '2026-12-02T10:00');
    setValue(element, '#event-end', '2026-12-02T11:00');
    await fixture.whenStable();

    findButton(element, 'Crear evento')?.click();
    await fixture.whenStable();

    expect(element.textContent).toContain('El evento se creó correctamente.');
    expect(findEventChip(element, 'Reunión sin descripción')).toBeDefined();
  });

  it('no ofrece al usuario autenticado como participante', async () => {
    fixture = setup('HUMAN_CAPITAL', 'Ana.Martinez@pigco.com');
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();

    findButton(element, 'Nuevo evento')?.click();
    await fixture.whenStable();

    const options = Array.from(
      element.querySelectorAll<HTMLLabelElement>('.participant-option'),
    ).map((label) => label.textContent ?? '');

    expect(options.some((text) => text.includes('Ana Martínez López'))).toBe(false);
    expect(options.some((text) => text.includes('Jorge Hernández Cruz'))).toBe(true);
  });

  it('crea un evento y lo muestra en el calendario', async () => {
    findButton(element, 'Nuevo evento')?.click();
    await fixture.whenStable();

    setValue(element, '#event-title', 'Capacitación de Excel');
    setValue(element, '#event-description', 'Taller intermedio');
    setValue(element, '#event-start', '2026-12-02T10:00');
    setValue(element, '#event-end', '2026-12-02T12:00');
    selectParticipant(element, 'Ana Martínez López');
    await fixture.whenStable();

    expect(element.textContent).toContain('1 participante(s) seleccionado(s).');
    expect(element.textContent).not.toContain('Inactivo Pérez');

    findButton(element, 'Crear evento')?.click();
    await fixture.whenStable();

    expect(element.textContent).toContain('El evento se creó correctamente.');
    expect(element.textContent).toContain('Diciembre de 2026');
    expect(findEventChip(element, 'Capacitación de Excel')).toBeDefined();

    findEventChip(element, 'Capacitación de Excel')?.click();
    await fixture.whenStable();

    expect(element.textContent).toContain('Ana Martínez López');
  });

  it('al editar envía null en los campos opcionales que el usuario vació', async () => {
    const service = TestBed.inject(EventsService);
    const update = vi.spyOn(service, 'updateEvent');

    await goToMonth(fixture, element, 2026, 10);
    findEventChip(element, 'Jornada de donación de sangre')?.click();
    await fixture.whenStable();
    findButton(element, 'Editar')?.click();
    await fixture.whenStable();

    setValue(element, '#event-description', '');
    setValue(element, '#event-location', '   ');
    setValue(element, '#event-meeting-url', '');
    await fixture.whenStable();

    findButton(element, 'Guardar cambios')?.click();
    await fixture.whenStable();

    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0]?.[1]).toMatchObject({
      description: null,
      location: null,
      meetingUrl: null,
    });
  });

  it('al editar conserva y recorta los campos opcionales con texto', async () => {
    const service = TestBed.inject(EventsService);
    const update = vi.spyOn(service, 'updateEvent');

    await goToMonth(fixture, element, 2026, 10);
    findEventChip(element, 'Jornada de donación de sangre')?.click();
    await fixture.whenStable();
    findButton(element, 'Editar')?.click();
    await fixture.whenStable();

    setValue(element, '#event-location', '  Auditorio  ');
    setValue(element, '#event-meeting-url', ' https://meet.example.com/abc ');
    await fixture.whenStable();

    findButton(element, 'Guardar cambios')?.click();
    await fixture.whenStable();

    expect(update.mock.calls[0]?.[1]).toMatchObject({
      location: 'Auditorio',
      meetingUrl: 'https://meet.example.com/abc',
    });
  });

  it('al crear omite los campos opcionales vacíos en lugar de enviar null', async () => {
    const service = TestBed.inject(EventsService);
    const create = vi.spyOn(service, 'createEvent');

    findButton(element, 'Nuevo evento')?.click();
    await fixture.whenStable();

    setValue(element, '#event-title', 'Reunión mínima');
    setValue(element, '#event-start', '2026-12-02T10:00');
    setValue(element, '#event-end', '2026-12-02T11:00');
    await fixture.whenStable();

    findButton(element, 'Crear evento')?.click();
    await fixture.whenStable();

    const body = create.mock.calls[0]?.[0];

    expect(body).toBeDefined();
    expect(body).not.toHaveProperty('description');
    expect(body).not.toHaveProperty('location');
    expect(body).not.toHaveProperty('meetingUrl');
  });

  describe('cierre de modales', () => {
    const pressEscape = async (selector: string): Promise<void> => {
      element
        .querySelector(selector)
        ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await fixture.whenStable();
    };

    const click = async (selector: string): Promise<void> => {
      element.querySelector<HTMLElement>(selector)?.click();
      await fixture.whenStable();
    };

    const openForm = async (): Promise<void> => {
      findButton(element, 'Nuevo evento')?.click();
      await fixture.whenStable();
    };

    const openDetail = async (): Promise<void> => {
      await goToMonth(fixture, element, 2026, 10);
      findEventChip(element, 'Jornada de donación de sangre')?.click();
      await fixture.whenStable();
    };

    const openConfirmation = async (): Promise<void> => {
      await openDetail();
      findButton(element, 'Cancelar reunión')?.click();
      await fixture.whenStable();
    };

    it('no cierra el formulario con clic en el fondo ni con Escape', async () => {
      await openForm();
      await click('.modal.show');
      await pressEscape('.modal.show');

      expect(element.querySelector('#event-title')).not.toBeNull();

      findButton(element, 'Cancelar')?.click();
      await fixture.whenStable();

      expect(element.querySelector('#event-title')).toBeNull();
    });

    it('no cierra el formulario al hacer clic dentro del cuadro de diálogo', async () => {
      await openForm();
      await click('.modal.show .modal-content');

      expect(element.querySelector('#event-title')).not.toBeNull();
    });

    it('no cierra el detalle con clic en el fondo ni con Escape', async () => {
      await openDetail();
      await click('.modal.show');
      await pressEscape('.modal.show');

      expect(element.querySelector('.event-detail-modal')).not.toBeNull();

      findButton(element, 'Cerrar')?.click();
      await fixture.whenStable();

      expect(element.querySelector('.event-detail-modal')).toBeNull();
    });

    it('no cierra el detalle al hacer clic dentro del cuadro de diálogo', async () => {
      await openDetail();
      await click('.modal.show .modal-content');

      expect(element.querySelector('.event-detail-modal')).not.toBeNull();
    });

    it('no cierra la confirmación con Escape ni con clic en el fondo', async () => {
      await openConfirmation();
      await pressEscape('.delete-confirm-modal');
      await click('.delete-confirm-modal');

      expect(element.querySelector('.delete-confirm-modal')).not.toBeNull();

      findButton(element, 'Volver')?.click();
      await fixture.whenStable();

      expect(element.querySelector('.delete-confirm-modal')).toBeNull();
      expect(element.textContent).not.toContain('se canceló correctamente');
    });

    it('no cierra la confirmación al hacer clic dentro del cuadro de diálogo', async () => {
      await openConfirmation();
      await click('.delete-confirm-modal .modal-content');

      expect(element.querySelector('.delete-confirm-modal')).not.toBeNull();
    });
  });

  it('edita un evento existente', async () => {
    await goToMonth(fixture, element, 2026, 10);

    findEventChip(element, 'Jornada de donación de sangre')?.click();
    await fixture.whenStable();
    findButton(element, 'Editar')?.click();
    await fixture.whenStable();

    expect(element.querySelector<HTMLInputElement>('#event-title')?.value).toBe(
      'Jornada de donación de sangre',
    );
    expect(element.textContent).toContain('2 participante(s) seleccionado(s).');

    setValue(element, '#event-title', 'Jornada de donación (actualizada)');
    await fixture.whenStable();

    findButton(element, 'Guardar cambios')?.click();
    await fixture.whenStable();

    expect(element.textContent).toContain('El evento se actualizó correctamente.');
    expect(findEventChip(element, 'Jornada de donación (actualizada)')).toBeDefined();
  });

  const openCancelConfirmation = async (): Promise<void> => {
    await goToMonth(fixture, element, 2026, 10);

    findEventChip(element, 'Jornada de donación de sangre')?.click();
    await fixture.whenStable();
    findButton(element, 'Cancelar reunión')?.click();
    await fixture.whenStable();
  };

  it('pide confirmación en un modal antes de cancelar una reunión', async () => {
    await openCancelConfirmation();

    expect(element.querySelector('.delete-confirm-modal')).not.toBeNull();
    expect(element.querySelector('#cancel-event-description')?.textContent).toContain(
      'Jornada de donación de sangre',
    );
    expect(findEventChip(element, 'Jornada de donación de sangre')).toBeDefined();
  });

  it('cancela la reunión cuando el usuario confirma', async () => {
    await openCancelConfirmation();

    findButton(element, 'Sí, cancelar reunión')?.click();
    await fixture.whenStable();

    expect(element.textContent).toContain('se canceló correctamente');
    expect(element.querySelector('.delete-confirm-modal')).toBeNull();
    expect(findEventChip(element, 'Jornada de donación de sangre')).toBeUndefined();
  });

  it('no cancela la reunión si el usuario pulsa "Volver"', async () => {
    await openCancelConfirmation();

    findButton(element, 'Volver')?.click();
    await fixture.whenStable();

    expect(element.querySelector('.delete-confirm-modal')).toBeNull();
    expect(element.textContent).not.toContain('se canceló correctamente');
    expect(findEventChip(element, 'Jornada de donación de sangre')).toBeDefined();
  });

  describe('Google Calendar', () => {
    it('muestra el estado desconectado y permite iniciar la conexión', async () => {
      expect(element.textContent).toContain('Google Calendar: no conectado');
      expect(findButton(element, 'Conectar Google Calendar')).toBeDefined();
      expect(findButton(element, 'Desconectar')).toBeUndefined();
    });

    it('muestra la cuenta conectada y permite desconectar', async () => {
      fixture = setup('HUMAN_CAPITAL', 'laura.gutierrez@pigco.com', {
        status: { connected: true, googleEmail: 'laura.pigco@gmail.com' },
      });
      element = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();

      expect(element.textContent).toContain('Google Calendar: laura.pigco@gmail.com');
      expect(findButton(element, 'Desconectar')).toBeDefined();
      expect(findButton(element, 'Conectar Google Calendar')).toBeUndefined();
    });

    it('redirige al navegador a la URL de autorización devuelta por el backend', async () => {
      const google = googleDouble();

      findButton(element, 'Conectar Google Calendar')?.click();
      await fixture.whenStable();

      expect(google.redirects).toEqual([DEFAULT_AUTHORIZATION_URL]);
      expect(element.textContent).not.toContain('No se pudo iniciar la conexión');
    });

    it('muestra un error si no se puede obtener la URL de autorización', async () => {
      fixture = setup('HUMAN_CAPITAL', 'laura.gutierrez@pigco.com', {
        authorizationError: true,
      });
      element = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();

      findButton(element, 'Conectar Google Calendar')?.click();
      await fixture.whenStable();

      expect(element.textContent).toContain('No se pudo iniciar la conexión con Google Calendar.');
      expect(googleDouble().redirects).toHaveLength(0);
    });

    it('desconecta la cuenta y actualiza el estado', async () => {
      fixture = setup('HUMAN_CAPITAL', 'laura.gutierrez@pigco.com', {
        status: { connected: true, googleEmail: 'laura.pigco@gmail.com' },
      });
      element = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();

      findButton(element, 'Desconectar')?.click();
      await fixture.whenStable();

      expect(element.textContent).toContain('Google Calendar se desconectó correctamente.');
      expect(element.textContent).toContain('Google Calendar: no conectado');
      expect(findButton(element, 'Conectar Google Calendar')).toBeDefined();
    });

    it('mantiene la conexión si el backend rechaza la desconexión', async () => {
      fixture = setup('HUMAN_CAPITAL', 'laura.gutierrez@pigco.com', {
        status: { connected: true, googleEmail: 'laura.pigco@gmail.com' },
        disconnectError: true,
      });
      element = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();

      findButton(element, 'Desconectar')?.click();
      await fixture.whenStable();

      expect(element.textContent).toContain('No se pudo desconectar Google Calendar.');
      expect(findButton(element, 'Desconectar')).toBeDefined();
    });

    it('muestra un error si falla la consulta del estado', async () => {
      fixture = setup('HUMAN_CAPITAL', 'laura.gutierrez@pigco.com', {
        statusError: true,
      });
      element = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();

      expect(element.textContent).toContain('No se pudo consultar el estado de Google Calendar.');
    });

    it('confirma la conexión tras el callback y limpia la URL', async () => {
      fixture = setup('HUMAN_CAPITAL', 'laura.gutierrez@pigco.com', {
        status: { connected: true, googleEmail: 'laura.pigco@gmail.com' },
        callbackOutcome: 'connected',
      });
      element = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();

      expect(element.textContent).toContain('Google Calendar se conectó correctamente.');
      expect(routerDouble().navigate).toHaveBeenCalledWith(['/events'], {
        replaceUrl: true,
        queryParams: {},
      });
    });

    it('no duplica las peticiones al volver de OAuth conectado y mantiene PIGCO', async () => {
      fixture = setup('HUMAN_CAPITAL', 'laura.gutierrez@pigco.com', {
        status: { connected: true, googleEmail: 'laura.pigco@gmail.com' },
        callbackOutcome: 'connected',
      });
      element = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();

      expect(element.textContent).toContain('Google Calendar se conectó correctamente.');
      // Google lo carga solo el callback; PIGCO y el estado, una sola vez cada uno.
      expect(googleDouble().getEventsCalls).toHaveLength(1);
      expect(googleDouble().getStatusCalls).toHaveLength(1);
      expect(eventsDouble().getEventsCalls).toHaveLength(1);
    });

    it('procesa una sola vez el callback aunque la ruta lo emita repetido', async () => {
      fixture = setup('HUMAN_CAPITAL', 'laura.gutierrez@pigco.com', {
        status: { connected: true, googleEmail: 'laura.pigco@gmail.com' },
        callbackOutcome: 'connected',
        repeatCallback: true,
      });
      await fixture.whenStable();

      expect(googleDouble().getEventsCalls).toHaveLength(1);
      expect(eventsDouble().getEventsCalls).toHaveLength(1);
      expect(routerDouble().navigate).toHaveBeenCalledTimes(1);
    });

    it('carga cada calendario una sola vez en el inicio normal', async () => {
      fixture = setup();
      element = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();

      expect(googleDouble().getEventsCalls).toHaveLength(1);
      expect(googleDouble().getStatusCalls).toHaveLength(1);
      expect(eventsDouble().getEventsCalls).toHaveLength(1);
      expect(element.textContent).not.toContain('Google Calendar se conectó correctamente.');
    });

    it('muestra un error tras un callback fallido y limpia la URL', async () => {
      fixture = setup('HUMAN_CAPITAL', 'laura.gutierrez@pigco.com', {
        callbackOutcome: 'error',
      });
      element = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();

      expect(element.textContent).toContain(
        'No se pudo conectar Google Calendar. Revisa los permisos e inténtalo de nuevo.',
      );
      expect(routerDouble().navigate).toHaveBeenCalledWith(['/events'], {
        replaceUrl: true,
        queryParams: {},
      });
    });

    it('no duplica las peticiones al volver con error de OAuth', async () => {
      fixture = setup('HUMAN_CAPITAL', 'laura.gutierrez@pigco.com', {
        callbackOutcome: 'error',
      });
      element = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();

      expect(element.textContent).toContain(
        'No se pudo conectar Google Calendar. Revisa los permisos e inténtalo de nuevo.',
      );
      expect(googleDouble().getEventsCalls).toHaveLength(1);
      expect(googleDouble().getStatusCalls).toHaveLength(1);
      expect(eventsDouble().getEventsCalls).toHaveLength(1);
    });

    it('pinta los eventos de Google en el calendario junto a los de PIGCO', async () => {
      fixture = setup('HUMAN_CAPITAL', 'laura.gutierrez@pigco.com', {
        status: { connected: true, googleEmail: 'laura.pigco@gmail.com' },
        events: GOOGLE_EVENTS,
      });
      element = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();
      await goToMonth(fixture, element, 2026, 10);

      expect(findGoogleEventChip(element, 'Vista con cliente (Google)')).toBeDefined();
      expect(findGoogleEventChip(element, 'Día de descanso (Google)')).toBeDefined();
      expect(element.textContent).toContain('Eventos de Google Calendar');
      expect(findEventChip(element, 'Reunión trimestral de resultados')).toBeDefined();
    });

    it('muestra el detalle de un evento de Google sin acciones de edición', async () => {
      fixture = setup('HUMAN_CAPITAL', 'laura.gutierrez@pigco.com', {
        status: { connected: true, googleEmail: 'laura.pigco@gmail.com' },
        events: GOOGLE_EVENTS,
      });
      element = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();
      await goToMonth(fixture, element, 2026, 10);

      findGoogleEventChip(element, 'Vista con cliente (Google)')?.click();
      await fixture.whenStable();

      expect(element.textContent).toContain('Detalle del evento de Google Calendar');
      expect(element.textContent).toContain('Google Meet');
      expect(element.textContent).toContain('Reunión externa importada de Google Calendar.');
      expect(
        element.querySelector<HTMLAnchorElement>('.calendar-event-google-modal a')?.href,
      ).toContain('calendar.google.com/event');
      expect(findButton(element, 'Editar')).toBeUndefined();
      expect(findButton(element, 'Cancelar reunión')).toBeUndefined();
    });

    it('avisa si falla Google pero conserva los eventos de PIGCO', async () => {
      fixture = setup('HUMAN_CAPITAL', 'laura.gutierrez@pigco.com', {
        status: { connected: true, googleEmail: 'laura.pigco@gmail.com' },
        eventsRemoteError: true,
      });
      element = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();
      await goToMonth(fixture, element, 2026, 10);

      expect(element.textContent).toContain(
        'No se pudieron cargar los eventos de Google Calendar. Los eventos de PIGCO siguen disponibles.',
      );
      expect(findEventChip(element, 'Reunión trimestral de resultados')).toBeDefined();
    });

    it('quita los eventos de Google al desconectar la cuenta', async () => {
      fixture = setup('HUMAN_CAPITAL', 'laura.gutierrez@pigco.com', {
        status: { connected: true, googleEmail: 'laura.pigco@gmail.com' },
        events: GOOGLE_EVENTS,
      });
      element = fixture.nativeElement as HTMLElement;
      await fixture.whenStable();
      await goToMonth(fixture, element, 2026, 10);

      expect(findGoogleEventChip(element, 'Vista con cliente (Google)')).toBeDefined();

      findButton(element, 'Desconectar')?.click();
      await fixture.whenStable();

      expect(findGoogleEventChip(element, 'Vista con cliente (Google)')).toBeUndefined();
      expect(findEventChip(element, 'Reunión trimestral de resultados')).toBeDefined();
    });
  });
});
