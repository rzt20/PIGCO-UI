import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { AuthService, type AuthUser } from '@core/auth/auth.service';
import { environment } from '@env/environment';
import type { EventPage, EventRequest, PigcoEvent } from '@features/events/models/event.model';
import { EventsService } from './events.service';

describe('EventsService', () => {
  let httpMock: HttpTestingController;

  const apiUrl = `${environment.apiUrl.replace(/\/$/, '')}/events`;

  const createUser = (role: AuthUser['role']): AuthUser => ({
    fullName: 'Usuario de prueba',
    email: 'prueba@pigco.com',
    role,
    mustChangePassword: false,
  });

  const createService = (role: AuthUser['role'] = 'HUMAN_CAPITAL'): EventsService => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { getCurrentUser: () => createUser(role) } },
      ],
    });

    httpMock = TestBed.inject(HttpTestingController);

    return TestBed.inject(EventsService);
  };

  const createEvent = (overrides: Partial<PigcoEvent> = {}): PigcoEvent => ({
    id: 'e7a10c20-0001-4b2d-9c3e-1f2a3b4c5d01',
    title: 'Reunión de equipo',
    description: 'Revisión semanal',
    location: 'Sala 1',
    startDate: '2026-11-20T16:00:00Z',
    endDate: '2026-11-20T18:00:00Z',
    createdBy: {
      id: '9a8b7c60-1d2e-4f3a-8b4c-5d6e7f809a01',
      fullName: 'Laura Gutiérrez',
      email: 'laura.gutierrez@pigco.com',
      role: 'HUMAN_CAPITAL',
      mustChangePassword: false,
    },
    ...overrides,
  });

  const createPage = (content: PigcoEvent[] = [createEvent()]): EventPage => ({
    content,
    page: { number: 0, size: 10, totalElements: content.length, totalPages: 1 },
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe('permisos por rol', () => {
    it('solo Capital Humano (CCHH) puede gestionar eventos', () => {
      expect(createService('HUMAN_CAPITAL').canManageEvents()).toBe(true);
      expect(createService('COLLABORATOR').canManageEvents()).toBe(false);
    });
  });

  describe('consulta', () => {
    it('lista los eventos con los filtros de paginación y fechas', async () => {
      const service = createService();
      const page = createPage();
      const result = firstValueFrom(
        service.getEvents({
          page: 0,
          size: 100,
          startDate: '2026-11-01T00:00:00Z',
          endDate: '2026-12-15T23:59:59Z',
        }),
      );

      const request = httpMock.expectOne((candidate) => candidate.url === apiUrl);

      expect(request.request.method).toBe('GET');
      expect(request.request.params.get('page')).toBe('0');
      expect(request.request.params.get('size')).toBe('100');
      expect(request.request.params.get('startDate')).toBe('2026-11-01T00:00:00Z');
      expect(request.request.params.get('endDate')).toBe('2026-12-15T23:59:59Z');

      request.flush(page);

      await expect(result).resolves.toEqual(page);
    });

    it('omite los filtros que no se envían', async () => {
      const service = createService();
      const result = firstValueFrom(service.getEvents());

      const request = httpMock.expectOne((candidate) => candidate.url === apiUrl);

      expect(request.request.params.keys()).toHaveLength(0);

      request.flush(createPage([]));

      await expect(result).resolves.toEqual(createPage([]));
    });

    it('obtiene un evento por id', async () => {
      const service = createService();
      const event = createEvent();
      const result = firstValueFrom(service.getEventById(event.id));

      const request = httpMock.expectOne(`${apiUrl}/${event.id}`);

      expect(request.request.method).toBe('GET');

      request.flush(event);

      await expect(result).resolves.toEqual(event);
    });

    it('propaga el 404 del backend', async () => {
      const service = createService();
      const result = firstValueFrom(service.getEventById('no-existe'));

      const request = httpMock.expectOne(`${apiUrl}/no-existe`);

      request.flush('Not found', { status: 404, statusText: 'Not Found' });

      await expect(result).rejects.toMatchObject({ status: 404 });
    });
  });

  describe('gestión', () => {
    const body: EventRequest = {
      title: 'Capacitación de Excel',
      description: 'Taller intermedio',
      location: 'Sala 2',
      startDate: '2026-12-02T16:00:00Z',
      endDate: '2026-12-02T18:00:00Z',
      participantIds: ['9a8b7c60-1d2e-4f3a-8b4c-5d6e7f809a03'],
    };

    it('crea el evento con participantIds', async () => {
      const service = createService();
      const created = createEvent({ title: body.title });
      const result = firstValueFrom(service.createEvent(body));

      const request = httpMock.expectOne(apiUrl);

      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual(body);

      request.flush(created, { status: 201, statusText: 'Created' });

      await expect(result).resolves.toEqual(created);
    });

    it('actualiza el evento', async () => {
      const service = createService();
      const event = createEvent();
      const result = firstValueFrom(service.updateEvent(event.id, body));

      const request = httpMock.expectOne(`${apiUrl}/${event.id}`);

      expect(request.request.method).toBe('PUT');
      expect(request.request.body).toEqual(body);

      request.flush({ ...event, title: body.title });

      await expect(result).resolves.toMatchObject({ title: body.title });
    });

    it('cancela el evento con DELETE y sin cuerpo', async () => {
      const service = createService();
      const event = createEvent();
      const result = firstValueFrom(service.cancelEvent(event.id));

      const request = httpMock.expectOne(`${apiUrl}/${event.id}`);

      expect(request.request.method).toBe('DELETE');
      expect(request.request.body).toBeNull();

      request.flush(null, { status: 204, statusText: 'No Content' });

      await expect(result).resolves.toBeNull();
    });

    it('propaga el 403 del backend al colaborador', async () => {
      const service = createService('COLLABORATOR');
      const result = firstValueFrom(service.createEvent(body));

      const request = httpMock.expectOne(apiUrl);

      request.flush('Forbidden', { status: 403, statusText: 'Forbidden' });

      await expect(result).rejects.toMatchObject({ status: 403 });
    });
  });
});
