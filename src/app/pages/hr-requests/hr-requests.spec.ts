import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthService, type AuthUser } from '@core/auth/auth.service';
import { environment } from '@env/environment';
import type { Employee } from '@features/employees/models/employee.model';
import type { HrRequest, HrRequestPage } from '@features/hr-requests/models/hr-request.model';
import { Clock } from '@shared/clock';
import { HrRequests } from './hr-requests';

const BACKEND_DEFAULT_PAGE_SIZE = 10;

/** Fecha fija para las pruebas: evita que dependan del día real de ejecución. */
const TODAY = new Date(2026, 10, 20);
const fakeClock: Clock = { now: () => TODAY };

describe('HrRequests', () => {
  let fixture: ComponentFixture<HrRequests>;
  let element: HTMLElement;
  let httpMock: HttpTestingController;

  const apiUrl = `${environment.apiUrl.replace(/\/$/, '')}/hr-requests`;

  const createUser = (role: AuthUser['role'], email: string): AuthUser => ({
    fullName: 'Usuario de prueba',
    email,
    role,
    mustChangePassword: false,
  });

  const createEmployee = (overrides: Partial<Employee> = {}): Employee => ({
    id: 'a1b2c3d4-0002-4000-8000-000000000002',
    fullName: 'Ana Martínez',
    email: 'ana.martinez@pigco.com',
    role: 'COLLABORATOR',
    position: 'Desarrolladora frontend',
    department: 'Tecnología',
    active: true,
    ...overrides,
  });

  const createRequest = (overrides: Partial<HrRequest> = {}): HrRequest => ({
    id: 'a1b2c3d4-0001-4000-8000-000000000001',
    type: 'VACATION',
    status: 'PENDING',
    description: 'Vacaciones de fin de año',
    startDate: '2026-12-14',
    endDate: '2026-12-18',
    createdAt: '2026-11-10T10:00:00Z',
    employee: createEmployee(),
    ...overrides,
  });

  const createPage = (
    content: HrRequest[] = [],
    totalElements = content.length,
  ): HrRequestPage => ({
    content,
    page: { number: 0, size: BACKEND_DEFAULT_PAGE_SIZE, totalElements, totalPages: 1 },
  });

  const setup = async (role: AuthUser['role'], email = 'prueba@pigco.com'): Promise<void> => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [HrRequests],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { getCurrentUser: () => createUser(role, email) } },
        { provide: Clock, useValue: fakeClock },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(HrRequests);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  };

  /** Responde la lista inicial y las cuatro consultas del resumen. */
  const flushInit = async (
    content: HrRequest[] = [],
    totals = { total: content.length, pending: 0, approved: 0, rejected: 0 },
    pageOverrides: Partial<HrRequestPage['page']> = {},
  ): Promise<void> => {
    const page = createPage(content);

    httpMock
      .expectOne(
        (request) =>
          request.url === apiUrl && request.method === 'GET' && !request.params.has('size'),
      )
      .flush({ ...page, page: { ...page.page, ...pageOverrides } });

    const summary: [string, number][] = [
      ['', totals.total],
      ['PENDING', totals.pending],
      ['APPROVED', totals.approved],
      ['REJECTED', totals.rejected],
    ];

    for (const [status, total] of summary) {
      httpMock
        .expectOne(
          (request) =>
            request.url === apiUrl &&
            request.method === 'GET' &&
            request.params.get('size') === '1' &&
            (request.params.get('status') ?? '') === status,
        )
        .flush(createPage([], total));
    }

    await fixture.whenStable();
    fixture.detectChanges();
  };

  const findButton = (text: string): HTMLButtonElement | undefined =>
    Array.from(element.querySelectorAll('button')).find((button) =>
      button.textContent?.includes(text),
    );

  /** Abre el detalle de la primera tarjeta y responde su GET. */
  const openDetail = async (request: HrRequest): Promise<void> => {
    findButton('Ver detalle')?.click();
    fixture.detectChanges();

    httpMock.expectOne(`${apiUrl}/${request.id}`).flush(request);

    await fixture.whenStable();
    fixture.detectChanges();
  };

  afterEach(() => {
    httpMock.verify();
  });

  it('carga las solicitudes desde el backend', async () => {
    await setup('HUMAN_CAPITAL');
    await flushInit([createRequest(), createRequest({ id: 'solicitud-2' })], {
      total: 2,
      pending: 2,
      approved: 0,
      rejected: 0,
    });

    expect(fixture.componentInstance).toBeTruthy();
    expect(element.querySelectorAll('.request-row')).toHaveLength(2);
  });

  it('filtra la lista al pulsar una tarjeta de resumen y la quita al pulsarla de nuevo', async () => {
    await setup('HUMAN_CAPITAL');
    await flushInit([createRequest()], { total: 1, pending: 1, approved: 0, rejected: 0 });

    const pendingCard = (): HTMLButtonElement | undefined => findButton('Pendientes');

    pendingCard()?.click();
    fixture.detectChanges();

    httpMock
      .expectOne(
        (request) =>
          request.url === apiUrl &&
          !request.params.has('size') &&
          request.params.get('status') === 'PENDING',
      )
      .flush(createPage([createRequest()]));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(pendingCard()?.getAttribute('aria-pressed')).toBe('true');
    expect(findButton('Restablecer filtros')?.disabled).toBe(false);
    expect(pendingCard()?.textContent).toContain('Filtrando la lista');

    pendingCard()?.click();
    fixture.detectChanges();

    httpMock
      .expectOne(
        (request) =>
          request.url === apiUrl && !request.params.has('size') && !request.params.has('status'),
      )
      .flush(createPage([createRequest()]));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(pendingCard()?.getAttribute('aria-pressed')).toBe('false');
  });

  it('filtra por tipo desde el selector y habilita restablecer', async () => {
    await setup('HUMAN_CAPITAL');
    await flushInit([createRequest()], { total: 1, pending: 1, approved: 0, rejected: 0 });

    const typeSelect = element.querySelector<HTMLSelectElement>('#type-filter');
    if (!typeSelect) {
      throw new Error('No se encontró el selector de tipo');
    }

    typeSelect.value = 'PERMISSION';
    typeSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    httpMock
      .expectOne(
        (request) =>
          request.url === apiUrl &&
          !request.params.has('size') &&
          request.params.get('type') === 'PERMISSION',
      )
      .flush(createPage([createRequest({ type: 'PERMISSION' })]));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(findButton('Restablecer filtros')?.disabled).toBe(false);
    expect(element.querySelector('.request-row')?.textContent).toContain('Permiso');
  });

  it('ordena por fecha ascendente desde el selector', async () => {
    await setup('HUMAN_CAPITAL');
    await flushInit([createRequest()], { total: 1, pending: 1, approved: 0, rejected: 0 });

    const sortSelect = element.querySelector<HTMLSelectElement>('#sort-filter');
    if (!sortSelect) {
      throw new Error('No se encontró el selector de orden');
    }

    sortSelect.value = 'ASC';
    sortSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    httpMock
      .expectOne(
        (request) =>
          request.url === apiUrl &&
          !request.params.has('size') &&
          request.params.get('sortDirection') === 'ASC',
      )
      .flush(createPage([createRequest()]));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(sortSelect?.value).toBe('ASC');
  });

  it('vuelve a la primera página al cambiar un filtro desde otra página', async () => {
    await setup('HUMAN_CAPITAL');
    await flushInit(
      [createRequest()],
      { total: 1, pending: 1, approved: 0, rejected: 0 },
      { totalPages: 2 },
    );

    findButton('Siguiente')?.click();
    fixture.detectChanges();

    httpMock
      .expectOne((request) => request.url === apiUrl && request.params.get('page') === '1')
      .flush({
        ...createPage([createRequest()], 11),
        page: { number: 1, size: 10, totalElements: 11, totalPages: 2 },
      });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.querySelector('.pager-status')?.textContent).toContain('Página 2');

    const typeSelect = element.querySelector<HTMLSelectElement>('#type-filter');
    if (!typeSelect) {
      throw new Error('No se encontró el selector de tipo');
    }

    typeSelect.value = 'PERMISSION';
    typeSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    httpMock
      .expectOne(
        (request) =>
          request.url === apiUrl &&
          request.params.get('type') === 'PERMISSION' &&
          request.params.get('page') === '0',
      )
      .flush({
        ...createPage([createRequest({ type: 'PERMISSION' })], 11),
        page: { number: 0, size: 10, totalElements: 11, totalPages: 2 },
      });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.querySelector('.pager-status')?.textContent).toContain('Página 1');
  });

  it('restablece estado, tipo y orden', async () => {
    await setup('HUMAN_CAPITAL');
    await flushInit([createRequest()], { total: 1, pending: 1, approved: 0, rejected: 0 });

    const typeSelect = element.querySelector<HTMLSelectElement>('#type-filter');
    if (!typeSelect) {
      throw new Error('No se encontró el selector de tipo');
    }

    typeSelect.value = 'VACATION';
    typeSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    httpMock
      .expectOne((request) => request.url === apiUrl && !request.params.has('size'))
      .flush(createPage([createRequest()]));
    await fixture.whenStable();
    fixture.detectChanges();

    findButton('Restablecer filtros')?.click();
    fixture.detectChanges();

    httpMock
      .expectOne(
        (request) =>
          request.url === apiUrl &&
          !request.params.has('size') &&
          !request.params.has('type') &&
          !request.params.has('status') &&
          !request.params.has('sortDirection'),
      )
      .flush(createPage([createRequest()]));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(typeSelect?.value).toBe('');
    expect(element.querySelector<HTMLSelectElement>('#sort-filter')?.value).toBe('DESC');
  });

  it('muestra la página actual y el total de páginas en la paginación', async () => {
    await setup('HUMAN_CAPITAL');
    await flushInit(
      [createRequest()],
      { total: 24, pending: 1, approved: 0, rejected: 0 },
      { totalElements: 24, totalPages: 3 },
    );

    expect(element.querySelector('.pager-status')?.textContent).toContain('Página 1 de 3');
  });

  it('abre el detalle al pulsar "Ver detalle"', async () => {
    await setup('HUMAN_CAPITAL');

    const request = createRequest();
    await flushInit([request], { total: 1, pending: 1, approved: 0, rejected: 0 });

    findButton('Ver detalle')?.click();
    fixture.detectChanges();

    httpMock.expectOne(`${apiUrl}/${request.id}`).flush(request);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.textContent).toContain('Detalle de la solicitud');
  });

  it('un colaborador ve sus solicitudes y puede crear', async () => {
    await setup('COLLABORATOR', 'ana.martinez@pigco.com');
    await flushInit([createRequest()], { total: 1, pending: 1, approved: 0, rejected: 0 });

    expect(element.querySelectorAll('.request-row')).toHaveLength(1);
    expect(findButton('Nueva solicitud')).toBeDefined();
  });

  it('un colaborador sin solicitudes ve el estado vacío', async () => {
    await setup('COLLABORATOR');
    await flushInit();

    expect(element.querySelectorAll('.request-row')).toHaveLength(0);
    expect(element.textContent).toContain('Todavía no hay solicitudes');
  });

  it('no muestra el botón de nueva solicitud a Capital Humano (CCHH)', async () => {
    await setup('HUMAN_CAPITAL');
    await flushInit();

    expect(findButton('Nueva solicitud')).toBeUndefined();
  });

  it('abre el formulario al pulsar "Nueva solicitud"', async () => {
    await setup('COLLABORATOR');
    await flushInit();

    findButton('Nueva solicitud')?.click();
    fixture.detectChanges();

    expect(element.querySelector('#request-description')).not.toBeNull();
  });

  it('muestra aprobar y rechazar solo a Capital Humano (CCHH) en solicitudes pendientes', async () => {
    await setup('HUMAN_CAPITAL');
    await flushInit([createRequest()], { total: 1, pending: 1, approved: 0, rejected: 0 });

    await openDetail(createRequest());

    expect(element.textContent).toContain('Aprobar');
    expect(element.textContent).toContain('Rechazar');
  });

  it('un colaborador no ve las acciones de decisión', async () => {
    await setup('COLLABORATOR', 'ana.martinez@pigco.com');
    await flushInit([createRequest()], { total: 1, pending: 1, approved: 0, rejected: 0 });

    await openDetail(createRequest());

    expect(element.textContent).not.toContain('Aprobar');
    expect(element.textContent).not.toContain('Rechazar');
  });

  describe('decisiones de Capital Humano (CCHH)', () => {
    const typeResponse = (value: string): void => {
      const textarea = element.querySelector<HTMLTextAreaElement>('#decision-response');

      if (!textarea) {
        throw new Error('No se encontró el campo de respuesta');
      }

      textarea.value = value;
      textarea.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    const setupPendingDetail = async (): Promise<HrRequest> => {
      const request = createRequest();

      await setup('HUMAN_CAPITAL');
      await flushInit([request], { total: 1, pending: 1, approved: 0, rejected: 0 });
      await openDetail(request);

      return request;
    };

    /** Descarta las recargas de lista y resumen que siguen a una decisión. */
    const discardReloads = (): void => {
      httpMock.match((request) => request.url === apiUrl && request.method === 'GET');
    };

    it('muestra un botón "Cerrar" en el pie junto a las acciones de decisión', async () => {
      await setupPendingDetail();

      const footer = element.querySelector('.modal-footer');
      const close = Array.from(footer?.querySelectorAll('button') ?? []).find((button) =>
        button.textContent?.includes('Cerrar'),
      );

      expect(close).toBeDefined();
      expect(footer?.textContent).toContain('Aprobar');
      expect(footer?.textContent).toContain('Rechazar');

      close?.click();
      fixture.detectChanges();

      expect(element.querySelector('#decision-response')).toBeNull();
    });

    it('deshabilita "Cerrar" mientras se guarda la decisión', async () => {
      const request = await setupPendingDetail();

      findButton('Aprobar')?.click();
      fixture.detectChanges();

      const close = Array.from(element.querySelectorAll('.modal-footer button')).find((button) =>
        button.textContent?.includes('Cerrar'),
      ) as HTMLButtonElement | undefined;

      expect(close?.disabled).toBe(true);

      httpMock
        .expectOne(`${apiUrl}/${request.id}/approve`)
        .flush(createRequest({ status: 'APPROVED' }));
      discardReloads();
    });

    it('envía {} al aprobar sin comentario', async () => {
      const request = await setupPendingDetail();

      findButton('Aprobar')?.click();

      const approve = httpMock.expectOne(`${apiUrl}/${request.id}/approve`);

      expect(approve.request.method).toBe('PUT');
      expect(approve.request.body).toEqual({});
      approve.flush(createRequest({ status: 'APPROVED' }));
      discardReloads();
    });

    it('envía {} cuando el comentario solo tiene espacios', async () => {
      const request = await setupPendingDetail();

      typeResponse('   ');
      findButton('Rechazar')?.click();

      const reject = httpMock.expectOne(`${apiUrl}/${request.id}/reject`);

      expect(reject.request.body).toEqual({});
      reject.flush(createRequest({ status: 'REJECTED' }));
      discardReloads();
    });

    it('envía el comentario sin espacios sobrantes', async () => {
      const request = await setupPendingDetail();

      typeResponse('  Aprobado, disfruta tus vacaciones  ');
      findButton('Aprobar')?.click();

      const approve = httpMock.expectOne(`${apiUrl}/${request.id}/approve`);

      expect(approve.request.body).toEqual({ response: 'Aprobado, disfruta tus vacaciones' });
      approve.flush(createRequest({ status: 'APPROVED' }));
      discardReloads();
    });

    it('muestra el spinner solo en "Rechazar" mientras se rechaza', async () => {
      const request = await setupPendingDetail();

      findButton('Rechazar')?.click();
      fixture.detectChanges();

      const reject = findButton('Rechazar');
      const approve = findButton('Aprobar');

      expect(reject?.querySelector('.spinner-border')).not.toBeNull();
      expect(approve?.querySelector('.spinner-border')).toBeNull();
      expect(reject?.disabled).toBe(true);
      expect(approve?.disabled).toBe(true);

      httpMock
        .expectOne(`${apiUrl}/${request.id}/reject`)
        .flush(createRequest({ status: 'REJECTED' }));
      discardReloads();
    });

    it('muestra el spinner solo en "Aprobar" mientras se aprueba', async () => {
      const request = await setupPendingDetail();

      findButton('Aprobar')?.click();
      fixture.detectChanges();

      expect(findButton('Aprobar')?.querySelector('.spinner-border')).not.toBeNull();
      expect(findButton('Rechazar')?.querySelector('.spinner-border')).toBeNull();

      httpMock
        .expectOne(`${apiUrl}/${request.id}/approve`)
        .flush(createRequest({ status: 'APPROVED' }));
      discardReloads();
    });

    it('quita el spinner y rehabilita los botones si la decisión falla', async () => {
      const request = await setupPendingDetail();

      findButton('Rechazar')?.click();
      httpMock
        .expectOne(`${apiUrl}/${request.id}/reject`)
        .flush({ message: 'Error' }, { status: 500, statusText: 'Server Error' });
      await fixture.whenStable();
      fixture.detectChanges();

      expect(element.querySelector('.spinner-border')).toBeNull();
      expect(findButton('Rechazar')?.disabled).toBe(false);
      expect(findButton('Aprobar')?.disabled).toBe(false);
    });
  });

  describe('creación de solicitudes', () => {
    const openForm = async (): Promise<void> => {
      await setup('COLLABORATOR');
      await flushInit();
      findButton('Nueva solicitud')?.click();
      fixture.detectChanges();
    };

    /** Fecha `yyyy-MM-dd` a `days` días de la fecha fija de pruebas (`TODAY`). */
    const isoDate = (days: number): string => {
      const date = new Date(TODAY);
      date.setDate(date.getDate() + days);
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');

      return `${date.getFullYear()}-${month}-${day}`;
    };

    const fillForm = (
      type: string,
      description: string,
      startDate = isoDate(7),
      endDate = isoDate(9),
    ): void => {
      const select = element.querySelector<HTMLSelectElement>('#request-type');
      const start = element.querySelector<HTMLInputElement>('#request-start-date');
      const end = element.querySelector<HTMLInputElement>('#request-end-date');
      const textarea = element.querySelector<HTMLTextAreaElement>('#request-description');

      if (!select || !start || !end || !textarea) {
        throw new Error('No se encontró el formulario');
      }

      select.value = type;
      select.dispatchEvent(new Event('change'));
      start.value = startDate;
      start.dispatchEvent(new Event('input'));
      end.value = endDate;
      end.dispatchEvent(new Event('input'));
      textarea.value = description;
      textarea.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    const submitForm = (): void => {
      element.querySelector('form')?.dispatchEvent(new Event('submit'));
      fixture.detectChanges();
    };

    it('no habilita el envío hasta completar la descripción', async () => {
      await openForm();

      expect(findButton('Enviar solicitud')?.disabled).toBe(true);

      fillForm('VACATION', 'Días pendientes');

      expect(findButton('Enviar solicitud')?.disabled).toBe(false);
    });

    it('envía la solicitud con el tipo, las fechas y la descripción sin espacios sobrantes', async () => {
      await openForm();
      fillForm('PERMISSION', '  Cita médica el viernes  ', isoDate(3), isoDate(3));

      submitForm();

      const create = httpMock.expectOne(
        (request) => request.url === apiUrl && request.method === 'POST',
      );

      expect(create.request.body).toEqual({
        type: 'PERMISSION',
        startDate: isoDate(3),
        endDate: isoDate(3),
        description: 'Cita médica el viernes',
      });

      create.flush(createRequest({ type: 'PERMISSION', description: 'Cita médica el viernes' }));
      await flushInit([createRequest()], { total: 1, pending: 1, approved: 0, rejected: 0 });

      expect(element.querySelector('#request-description')).toBeNull();
      expect(element.textContent).toContain('Tu solicitud se registró correctamente');
      expect(element.querySelectorAll('.request-row')).toHaveLength(1);
    });

    it('no envía nada si la descripción está vacía o solo tiene espacios', async () => {
      await openForm();
      fillForm('VACATION', '   ');

      submitForm();

      httpMock.expectNone((request) => request.method === 'POST');

      expect(element.textContent).toContain('La descripción es obligatoria.');
      expect(element.querySelector('#request-description')).not.toBeNull();
    });

    it('muestra los calendarios Desde y Hasta sin permitir días pasados', async () => {
      await openForm();

      const start = element.querySelector<HTMLInputElement>('#request-start-date');
      const end = element.querySelector<HTMLInputElement>('#request-end-date');

      expect(start?.type).toBe('date');
      expect(end?.type).toBe('date');
      expect(start?.min).toBe(isoDate(0));
      expect(end?.min).toBe(isoDate(0));

      fillForm('VACATION', 'Vacaciones', isoDate(5), isoDate(6));

      expect(end?.min).toBe(isoDate(5));
    });

    it('no envía nada si la fecha de inicio es anterior a hoy', async () => {
      await openForm();
      fillForm('VACATION', 'Vacaciones', isoDate(-1), isoDate(2));

      submitForm();

      httpMock.expectNone((request) => request.method === 'POST');
      expect(element.textContent).toContain('La fecha de inicio no puede ser anterior a hoy.');
    });

    it('no envía nada si la fecha de fin es anterior a la de inicio', async () => {
      await openForm();
      fillForm('VACATION', 'Vacaciones', isoDate(5), isoDate(4));

      submitForm();

      httpMock.expectNone((request) => request.method === 'POST');
      expect(element.textContent).toContain(
        'La fecha de fin no puede ser anterior a la de inicio.',
      );
    });

    it('muestra el período solicitado en la fila', async () => {
      await setup('COLLABORATOR');
      await flushInit([createRequest()], { total: 1, pending: 1, approved: 0, rejected: 0 });

      expect(element.querySelector('.request-row')?.textContent).toContain(
        '14/12/2026 – 18/12/2026',
      );
    });

    it('muestra el error y conserva el formulario si el backend falla', async () => {
      await openForm();
      fillForm('VACATION', 'Vacaciones de diciembre');

      submitForm();

      httpMock
        .expectOne((request) => request.url === apiUrl && request.method === 'POST')
        .flush({ message: 'Error' }, { status: 500, statusText: 'Server Error' });
      await fixture.whenStable();
      fixture.detectChanges();

      expect(element.querySelector('#request-description')).not.toBeNull();
      expect(element.querySelector('.alert-danger')).not.toBeNull();
      expect(element.querySelector('.spinner-border')).toBeNull();
    });
  });

  describe('estado tras aprobar o rechazar', () => {
    const decideAndReload = async (
      action: 'Aprobar' | 'Rechazar',
      path: 'approve' | 'reject',
      status: 'APPROVED' | 'REJECTED',
    ): Promise<void> => {
      const request = createRequest();

      await setup('HUMAN_CAPITAL');
      await flushInit([request], { total: 1, pending: 1, approved: 0, rejected: 0 });
      await openDetail(request);

      findButton(action)?.click();
      httpMock
        .expectOne(`${apiUrl}/${request.id}/${path}`)
        .flush(createRequest({ status, response: 'Listo' }));

      await flushInit([createRequest({ status })], {
        total: 1,
        pending: 0,
        approved: status === 'APPROVED' ? 1 : 0,
        rejected: status === 'REJECTED' ? 1 : 0,
      });
    };

    it('actualiza el detalle y recarga lista y resumen tras aprobar', async () => {
      await decideAndReload('Aprobar', 'approve', 'APPROVED');

      expect(element.textContent).toContain('La solicitud fue aprobada.');
      expect(element.textContent).toContain('Aprobada');
      expect(findButton('Aprobar')).toBeUndefined();
      expect(findButton('Rechazar')).toBeUndefined();
    });

    it('actualiza el detalle y recarga lista y resumen tras rechazar', async () => {
      await decideAndReload('Rechazar', 'reject', 'REJECTED');

      expect(element.textContent).toContain('La solicitud fue rechazada.');
      expect(element.textContent).toContain('Rechazada');
      expect(findButton('Aprobar')).toBeUndefined();
      expect(findButton('Rechazar')).toBeUndefined();
    });
  });

  describe('cierre de modales', () => {
    const pressEscape = (): void => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
    };

    it('no cierra el formulario con Escape ni al hacer clic fuera', async () => {
      await setup('COLLABORATOR');
      await flushInit();
      findButton('Nueva solicitud')?.click();
      fixture.detectChanges();

      pressEscape();
      element.querySelector<HTMLElement>('.modal')?.click();
      fixture.detectChanges();

      expect(element.querySelector('#request-description')).not.toBeNull();

      findButton('Cancelar')?.click();
      fixture.detectChanges();

      expect(element.querySelector('#request-description')).toBeNull();
    });

    it('no cierra el formulario al hacer clic dentro del diálogo', async () => {
      await setup('COLLABORATOR');
      await flushInit();
      findButton('Nueva solicitud')?.click();
      fixture.detectChanges();

      element.querySelector<HTMLElement>('.modal-content')?.click();
      fixture.detectChanges();

      expect(element.querySelector('#request-description')).not.toBeNull();
    });

    it('no cierra el detalle con Escape ni al hacer clic fuera', async () => {
      const request = createRequest();

      await setup('HUMAN_CAPITAL');
      await flushInit([request], { total: 1, pending: 1, approved: 0, rejected: 0 });
      await openDetail(request);

      pressEscape();
      element.querySelector<HTMLElement>('.modal')?.click();
      fixture.detectChanges();

      expect(element.querySelector('.modal')).not.toBeNull();

      findButton('Cerrar')?.click();
      fixture.detectChanges();

      expect(element.querySelector('.modal')).toBeNull();
    });

    it('no cierra el detalle mientras se guarda una decisión', async () => {
      const request = createRequest();

      await setup('HUMAN_CAPITAL');
      await flushInit([request], { total: 1, pending: 1, approved: 0, rejected: 0 });
      await openDetail(request);

      findButton('Aprobar')?.click();
      fixture.detectChanges();
      element.querySelector<HTMLButtonElement>('.modal [aria-label="Cerrar"]')?.click();
      fixture.detectChanges();

      expect(element.querySelector('.modal')).not.toBeNull();

      httpMock
        .expectOne(`${apiUrl}/${request.id}/approve`)
        .flush(createRequest({ status: 'APPROVED' }));
      httpMock.match((req) => req.url === apiUrl && req.method === 'GET');
    });
  });

  it('no rompe la pantalla si falla una consulta del resumen', async () => {
    await setup('HUMAN_CAPITAL');

    httpMock
      .expectOne((request) => !request.params.has('size'))
      .flush(createPage([createRequest()]));

    const summaryCalls = httpMock.match((request) => request.params.get('size') === '1');

    expect(summaryCalls).toHaveLength(4);

    summaryCalls[0].flush({ message: 'Error' }, { status: 500, statusText: 'Server Error' });

    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.querySelectorAll('.request-row')).toHaveLength(1);
  });
});
