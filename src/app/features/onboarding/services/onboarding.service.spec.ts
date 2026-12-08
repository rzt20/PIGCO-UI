import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import type {
  Checklist,
  ChecklistItem,
  ChecklistPage,
} from '@features/onboarding/models/onboarding.model';
import { OnboardingService } from './onboarding.service';

describe('OnboardingService', () => {
  let service: OnboardingService;
  let httpMock: HttpTestingController;

  const apiUrl = `${environment.apiUrl}/onboarding/checklists`;

  const checklist: Checklist = {
    id: 'a1b2c3d4-0001-4000-8000-000000000001',
    employee: {
      id: 'a1b2c3d4-0002-4000-8000-000000000002',
      fullName: 'Ana Martínez',
      email: 'ana.martinez@pigco.com',
      position: 'Desarrolladora frontend',
      department: 'Tecnología',
      role: 'COLLABORATOR',
      active: true,
    },
    status: 'IN_PROGRESS',
    items: [
      {
        id: 'a1b2c3d4-0003-4000-8000-000000000003',
        title: 'Firmar contrato',
        description: 'Firma del contrato de trabajo',
        completed: true,
        completedAt: '2026-11-10T15:00:00Z',
      },
      {
        id: 'a1b2c3d4-0004-4000-8000-000000000004',
        title: 'Configurar equipo',
        description: 'Entrega de laptop y accesos',
        completed: false,
      },
    ],
  };

  const item: ChecklistItem = checklist.items[1] as ChecklistItem;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(OnboardingService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('lista los checklists con paginación (GET /onboarding/checklists)', async () => {
    const page: ChecklistPage = {
      content: [checklist],
      page: { number: 0, size: 100, totalElements: 1, totalPages: 1 },
    };

    const response = firstValueFrom(service.getChecklists());
    const request = httpMock.expectOne(`${apiUrl}?page=0&size=100`);

    expect(request.request.method).toBe('GET');
    request.flush(page);

    await expect(response).resolves.toEqual(page);
  });

  it('consulta un checklist por id (GET /onboarding/checklists/{id})', async () => {
    const response = firstValueFrom(service.getChecklistById(checklist.id));
    const request = httpMock.expectOne(`${apiUrl}/${checklist.id}`);

    expect(request.request.method).toBe('GET');
    request.flush(checklist);

    await expect(response).resolves.toEqual(checklist);
  });

  it('crea un checklist para un empleado (POST /onboarding/checklists)', async () => {
    const body = { employeeId: checklist.employee.id };

    const response = firstValueFrom(service.createChecklist(body));
    const request = httpMock.expectOne(apiUrl);

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(body);
    request.flush(checklist, { status: 201, statusText: 'Created' });

    await expect(response).resolves.toEqual(checklist);
  });

  it('añade un ítem al checklist (POST /onboarding/checklists/{id}/items)', async () => {
    const body = { title: 'Leer políticas', description: 'Políticas internas' };

    const response = firstValueFrom(service.createChecklistItem(checklist.id, body));
    const request = httpMock.expectOne(`${apiUrl}/${checklist.id}/items`);

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(body);
    request.flush(item, { status: 201, statusText: 'Created' });

    await expect(response).resolves.toEqual(item);
  });

  it('actualiza el estado de un ítem (PUT /onboarding/checklists/{id}/items/{itemId})', async () => {
    const updated = { ...item, completed: true, completedAt: '2026-11-11T10:00:00Z' };

    const response = firstValueFrom(
      service.updateChecklistItem(checklist.id, item.id, { completed: true }),
    );
    const request = httpMock.expectOne(`${apiUrl}/${checklist.id}/items/${item.id}`);

    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ completed: true });
    request.flush(updated);

    await expect(response).resolves.toEqual(updated);
  });

  it('propaga el ProblemDetail cuando el checklist no existe (404)', async () => {
    const response = firstValueFrom(service.getChecklistById('checklist-inexistente'));
    const request = httpMock.expectOne(`${apiUrl}/checklist-inexistente`);

    request.flush(
      {
        type: 'about:blank',
        title: 'Resource not found',
        status: 404,
        detail: 'Checklist not found',
      },
      { status: 404, statusText: 'Not Found' },
    );

    await expect(response).rejects.toMatchObject({ status: 404 });
  });

  it('propaga el acceso denegado al crear un checklist (403)', async () => {
    const response = firstValueFrom(service.createChecklist({ employeeId: 'empleado-1' }));
    const request = httpMock.expectOne(apiUrl);

    request.flush(
      {
        type: 'about:blank',
        title: 'Forbidden',
        status: 403,
        detail: 'Access denied',
      },
      { status: 403, statusText: 'Forbidden' },
    );

    await expect(response).rejects.toMatchObject({ status: 403 });
  });
});
