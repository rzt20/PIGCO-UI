import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import type {
  Notification,
  NotificationPage,
} from '@features/notifications/models/notification.model';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let httpMock: HttpTestingController;

  const apiUrl = `${environment.apiUrl.replace(/\/$/, '')}/notifications`;

  const createNotification = (overrides: Partial<Notification> = {}): Notification => ({
    id: 'c1a2b3d4-0001-4e5f-8a9b-0c1d2e3f4a01',
    title: 'Solicitud aprobada',
    message: 'Tu solicitud de VACATION fue aprobada.',
    type: 'HR_REQUEST',
    read: false,
    createdAt: '2026-11-14T16:00:00Z',
    referenceId: 'd1a2b3c4-0002-4e5f-8a9b-0c1d2e3f4a02',
    ...overrides,
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(NotificationsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('consulta GET /notifications con la paginación', async () => {
    const page: NotificationPage = {
      content: [createNotification()],
      page: { number: 1, size: 10, totalElements: 11, totalPages: 2 },
    };
    const result = firstValueFrom(service.getNotifications({ page: 1, size: 10 }));

    const request = httpMock.expectOne((candidate) => candidate.url === apiUrl);

    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('size')).toBe('10');

    request.flush(page);

    await expect(result).resolves.toEqual(page);
  });

  it('no envía parámetros si no se indican filtros', async () => {
    const result = firstValueFrom(service.getNotifications());

    const request = httpMock.expectOne((candidate) => candidate.url === apiUrl);

    expect(request.request.params.keys()).toEqual([]);

    request.flush({ content: [], page: { number: 0, size: 10, totalElements: 0, totalPages: 0 } });
    await result;
  });

  it('ordena la página de la más reciente a la más antigua', async () => {
    const older = createNotification({ id: 'old', createdAt: '2026-11-10T09:00:00Z' });
    const newest = createNotification({ id: 'new', createdAt: '2026-11-14T18:30:00Z' });
    const middle = createNotification({ id: 'mid', createdAt: '2026-11-12T12:00:00Z' });
    const result = firstValueFrom(service.getNotifications({ page: 0, size: 10 }));

    httpMock
      .expectOne((candidate) => candidate.url === apiUrl)
      .flush({
        content: [older, newest, middle],
        page: { number: 0, size: 10, totalElements: 3, totalPages: 1 },
      });

    const page = await result;
    expect(page.content.map((notification) => notification.id)).toEqual(['new', 'mid', 'old']);
  });

  it('marca como leída con PUT /notifications/{id}/read', async () => {
    const notification = createNotification();
    const result = firstValueFrom(service.markAsRead(notification.id));

    const request = httpMock.expectOne(`${apiUrl}/${notification.id}/read`);

    expect(request.request.method).toBe('PUT');

    request.flush(null, { status: 204, statusText: 'No Content' });

    await expect(result).resolves.toBeNull();
  });

  it('marca todas como leídas con PUT /notifications/read-all', async () => {
    const result = firstValueFrom(service.markAllAsRead());

    const request = httpMock.expectOne(`${apiUrl}/read-all`);

    expect(request.request.method).toBe('PUT');

    request.flush(null, { status: 204, statusText: 'No Content' });

    await expect(result).resolves.toBeNull();
  });

  it('propaga el 404 del backend al marcar como leída', async () => {
    const result = firstValueFrom(service.markAsRead('no-existe'));

    httpMock
      .expectOne(`${apiUrl}/no-existe/read`)
      .flush('Not found', { status: 404, statusText: 'Not Found' });

    await expect(result).rejects.toMatchObject({ status: 404 });
  });
});
