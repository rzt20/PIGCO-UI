import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';
import type {
  GoogleCalendarAuthorizationUrl,
  GoogleCalendarEventsResponse,
  GoogleCalendarStatus,
} from '@features/google-calendar/models/google-calendar.model';
import { firstValueFrom } from 'rxjs';
import { GoogleCalendarService } from './google-calendar.service';

describe('GoogleCalendarService', () => {
  let httpMock: HttpTestingController;

  const apiUrl = `${environment.apiUrl.replace(/\/$/, '')}/google-calendar`;

  const createService = (): GoogleCalendarService => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    httpMock = TestBed.inject(HttpTestingController);

    return TestBed.inject(GoogleCalendarService);
  };

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  it('consulta el estado de la conexión', async () => {
    const service = createService();
    const status: GoogleCalendarStatus = {
      connected: true,
      googleEmail: 'usuario@pigco.com',
    };
    const result = firstValueFrom(service.getStatus());

    const request = httpMock.expectOne(`${apiUrl}/status`);

    expect(request.request.method).toBe('GET');

    request.flush(status);

    await expect(result).resolves.toEqual(status);
  });

  it('obtiene la URL de autorización con POST', async () => {
    const service = createService();
    const response: GoogleCalendarAuthorizationUrl = {
      authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?state=abc',
    };
    const result = firstValueFrom(service.getAuthorizationUrl());

    const request = httpMock.expectOne(`${apiUrl}/connect`);

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({});

    request.flush(response);

    await expect(result).resolves.toEqual(response);
  });

  it('consulta los eventos de Google en el rango indicado', async () => {
    const service = createService();
    const response: GoogleCalendarEventsResponse = {
      connected: true,
      error: false,
      events: [
        {
          id: 'google-event-id',
          title: 'Reunión de Google',
          startDate: '2026-11-02T10:00:00Z',
          endDate: '2026-11-02T11:00:00Z',
          allDay: false,
        },
      ],
    };
    const startDate = '2026-11-01T00:00:00.000Z';
    const endDate = '2026-12-01T00:00:00.000Z';
    const result = firstValueFrom(service.getEvents(startDate, endDate));

    const request = httpMock.expectOne(
      (req) =>
        req.url === `${apiUrl}/events` &&
        req.params.get('startDate') === startDate &&
        req.params.get('endDate') === endDate,
    );

    expect(request.request.method).toBe('GET');

    request.flush(response);

    await expect(result).resolves.toEqual(response);
  });

  it('desconecta con DELETE y sin cuerpo', async () => {
    const service = createService();
    const result = firstValueFrom(service.disconnect());

    const request = httpMock.expectOne(`${apiUrl}/disconnect`);

    expect(request.request.method).toBe('DELETE');
    expect(request.request.body).toBeNull();

    request.flush(null, { status: 204, statusText: 'No Content' });

    await expect(result).resolves.toBeNull();
  });

  it('navega a la URL de autorización sin exponer tokens al frontend', () => {
    const service = createService();
    const authorizationUrl = 'https://accounts.google.com/o/oauth2/v2/auth?state=abc';
    const assign = vi.fn();

    Object.assign(service, { assignLocation: assign });
    service.redirectToGoogle(authorizationUrl);

    expect(assign).toHaveBeenCalledWith(authorizationUrl);
  });
});
