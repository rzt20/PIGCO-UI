import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { AuthService, type AuthUser } from '@core/auth/auth.service';
import { environment } from '@env/environment';
import type { HrRequest, HrRequestPage } from '@features/hr-requests/models/hr-request.model';
import { HrRequestsService } from './hr-requests.service';

describe('HrRequestsService', () => {
  let httpMock: HttpTestingController;

  const apiUrl = `${environment.apiUrl.replace(/\/$/, '')}/hr-requests`;

  const createUser = (role: AuthUser['role']): AuthUser => ({
    fullName: 'Usuario de prueba',
    email: 'prueba@pigco.com',
    role,
    mustChangePassword: false,
  });

  const createService = (role: AuthUser['role']): HrRequestsService => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            getCurrentUser: () => createUser(role),
          },
        },
      ],
    });

    httpMock = TestBed.inject(HttpTestingController);

    return TestBed.inject(HrRequestsService);
  };

  const createRequest = (overrides: Partial<HrRequest> = {}): HrRequest => ({
    id: 'a1b2c3d4-0001-4000-8000-000000000001',
    type: 'VACATION',
    status: 'PENDING',
    description: 'Vacaciones de diciembre',
    startDate: '2026-12-14',
    endDate: '2026-12-18',
    createdAt: '2026-11-10T10:00:00Z',
    ...overrides,
  });

  const createPage = (
    content: HrRequest[] = [],
    totalElements = content.length,
  ): HrRequestPage => ({
    content,
    page: {
      number: 0,
      size: 10,
      totalElements,
      totalPages: totalElements > 0 ? 1 : 0,
    },
  });

  afterEach(() => {
    httpMock.verify();
    TestBed.resetTestingModule();
  });

  it('consulta la lista sin enviar size para usar el default del backend', async () => {
    const service = createService('HUMAN_CAPITAL');
    const page = createPage([createRequest()]);
    const promise = firstValueFrom(service.getRequests());

    const request = httpMock.expectOne(
      (candidate) => candidate.url === apiUrl && candidate.method === 'GET',
    );

    expect(request.request.params.get('page')).toBe('0');
    expect(request.request.params.has('size')).toBe(false);
    expect(request.request.params.has('type')).toBe(false);
    expect(request.request.params.has('status')).toBe(false);

    request.flush(page);

    await expect(promise).resolves.toEqual(page);
  });

  it('entrega las solicitudes de la más reciente a la más antigua', async () => {
    const service = createService('HUMAN_CAPITAL');
    const promise = firstValueFrom(service.getRequests());

    httpMock
      .expectOne((candidate) => candidate.url === apiUrl && candidate.method === 'GET')
      .flush(
        createPage([
          createRequest({ id: 'old', createdAt: '2026-11-01T10:00:00Z' }),
          createRequest({ id: 'new', createdAt: '2026-11-20T10:00:00Z' }),
        ]),
      );

    const page = await promise;
    expect(page.content.map(({ id }) => id)).toEqual(['new', 'old']);
  });

  it('envía sortDirection y respeta el orden ascendente que devuelve el backend', async () => {
    const service = createService('HUMAN_CAPITAL');
    const promise = firstValueFrom(
      service.getRequests({ status: 'PENDING', sortDirection: 'ASC' }),
    );

    const request = httpMock.expectOne(
      (candidate) => candidate.url === apiUrl && candidate.method === 'GET',
    );

    expect(request.request.params.get('sortDirection')).toBe('ASC');

    request.flush(
      createPage([
        createRequest({ id: 'old', createdAt: '2026-11-01T10:00:00Z' }),
        createRequest({ id: 'new', createdAt: '2026-11-20T10:00:00Z' }),
      ]),
    );

    const page = await promise;
    expect(page.content.map(({ id }) => id)).toEqual(['old', 'new']);
  });

  it('envía los filtros de tipo y estado', async () => {
    const service = createService('HUMAN_CAPITAL');
    const promise = firstValueFrom(
      service.getRequests({
        page: 2,
        size: 5,
        type: 'PERMISSION',
        status: 'APPROVED',
      }),
    );

    const request = httpMock.expectOne(
      (candidate) => candidate.url === apiUrl && candidate.method === 'GET',
    );

    expect(request.request.params.get('page')).toBe('2');
    expect(request.request.params.get('size')).toBe('5');
    expect(request.request.params.get('type')).toBe('PERMISSION');
    expect(request.request.params.get('status')).toBe('APPROVED');

    request.flush(createPage());

    await expect(promise).resolves.toBeTruthy();
  });

  it('obtiene el detalle de una solicitud', async () => {
    const service = createService('COLLABORATOR');
    const expected = createRequest();
    const promise = firstValueFrom(service.getRequestById(expected.id));

    httpMock.expectOne(`${apiUrl}/${expected.id}`).flush(expected);

    await expect(promise).resolves.toEqual(expected);
  });

  it('crea una solicitud con POST', async () => {
    const service = createService('COLLABORATOR');
    const body = {
      type: 'PERMISSION' as const,
      startDate: '2026-12-04',
      endDate: '2026-12-04',
      description: 'Cita médica',
    };

    const promise = firstValueFrom(service.createRequest(body));

    const request = httpMock.expectOne(
      (candidate) => candidate.url === apiUrl && candidate.method === 'POST',
    );

    expect(request.request.body).toEqual(body);

    request.flush(
      createRequest({
        type: 'PERMISSION',
        description: 'Cita médica',
      }),
    );

    await expect(promise).resolves.toMatchObject({
      type: 'PERMISSION',
      description: 'Cita médica',
    });
  });

  it('aprueba una solicitud con PUT', async () => {
    const service = createService('HUMAN_CAPITAL');
    const promise = firstValueFrom(
      service.approveRequest('solicitud-1', {
        response: 'Aprobado',
      }),
    );

    const request = httpMock.expectOne(`${apiUrl}/solicitud-1/approve`);

    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ response: 'Aprobado' });

    request.flush(createRequest({ status: 'APPROVED' }));

    await expect(promise).resolves.toMatchObject({
      status: 'APPROVED',
    });
  });

  it('rechaza una solicitud con PUT y respuesta opcional', async () => {
    const service = createService('HUMAN_CAPITAL');
    const promise = firstValueFrom(service.rejectRequest('solicitud-2'));

    const request = httpMock.expectOne(`${apiUrl}/solicitud-2/reject`);

    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({});

    request.flush(createRequest({ status: 'REJECTED' }));

    await expect(promise).resolves.toMatchObject({
      status: 'REJECTED',
    });
  });

  it('aprueba sin cuerpo enviando un objeto JSON vacío', async () => {
    const service = createService('HUMAN_CAPITAL');
    const approved = firstValueFrom(service.approveRequest('solicitud-3'));

    const approve = httpMock.expectOne(`${apiUrl}/solicitud-3/approve`);

    expect(approve.request.body).toEqual({});
    approve.flush(createRequest({ status: 'APPROVED' }));

    await expect(approved).resolves.toMatchObject({ status: 'APPROVED' });
  });

  it('solo permite crear a los colaboradores', () => {
    expect(createService('COLLABORATOR').canCreate()).toBe(true);
    expect(createService('HUMAN_CAPITAL').canCreate()).toBe(false);
  });

  it('solo permite decidir a Capital Humano (CCHH)', () => {
    expect(createService('COLLABORATOR').canDecide()).toBe(false);
    expect(createService('HUMAN_CAPITAL').canDecide()).toBe(true);
  });
});
