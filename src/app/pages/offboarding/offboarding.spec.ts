import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';
import type { Employee } from '@features/employees/models/employee.model';
import type {
  OffboardingChecklist,
  OffboardingChecklistPage,
} from '@features/offboarding/models/offboarding.model';
import { Offboarding } from './offboarding';

describe('Offboarding', () => {
  let fixture: ComponentFixture<Offboarding>;
  let element: HTMLElement;
  let httpMock: HttpTestingController;

  const apiUrl = `${environment.apiUrl}/offboarding/checklists`;

  const employee: Employee = {
    id: 'a1b2c3d4-0002-4000-8000-000000000002',
    fullName: 'Ana Martínez',
    email: 'ana.martinez@pigco.com',
    position: 'Desarrolladora frontend',
    department: 'Tecnología',
    role: 'COLLABORATOR',
    active: false,
    deactivationReasonType: 'RESIGNATION',
    deactivationReasonDetail: 'Renuncia voluntaria.',
    deactivatedAt: '2026-12-07T12:00:00Z',
  };

  const checklist: OffboardingChecklist = {
    id: 'a1b2c3d4-0001-4000-8000-000000000001',
    employee,
    status: 'IN_PROGRESS',
    createdAt: '2026-12-07T12:00:00Z',
    items: [
      {
        id: 'a1b2c3d4-0003-4000-8000-000000000003',
        step: 'MOTIVE_DOCUMENTATION',
        title: 'Definir el motivo y la documentación',
        completed: true,
        completedAt: '2026-12-07T12:05:00Z',
      },
      {
        id: 'a1b2c3d4-0004-4000-8000-000000000004',
        step: 'ASSET_RETURN_ACCESS_REVOCATION',
        title: 'Entrega de bienes y cierre de accesos',
        completed: false,
      },
    ],
  };

  const checklistPage = (
    content: OffboardingChecklist[],
    page: OffboardingChecklistPage['page'] = {
      number: 0,
      size: 10,
      totalElements: content.length,
      totalPages: 1,
    },
  ): OffboardingChecklistPage => ({ content, page });

  interface TestProblemDetail {
    type: string;
    title: string;
    status: number;
    detail: string;
  }

  const problem = (status: number, title: string): TestProblemDetail => ({
    type: 'about:blank',
    title,
    status,
    detail: title,
  });

  const findButton = (text: string): HTMLButtonElement | undefined =>
    Array.from(element.querySelectorAll('button')).find((button) =>
      button.textContent?.includes(text),
    );

  const loadCases = async (content: OffboardingChecklist[] = [checklist]): Promise<void> => {
    httpMock.expectOne(`${apiUrl}?page=0&size=10`).flush(checklistPage(content));
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Offboarding],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Offboarding);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create', async () => {
    await loadCases();

    expect(fixture.componentInstance).toBeTruthy();
  });

  it('avanza a la siguiente página con el tamaño que soporta el backend', async () => {
    const page = { number: 0, size: 10, totalElements: 12, totalPages: 2 };

    httpMock.expectOne(`${apiUrl}?page=0&size=10`).flush(checklistPage([checklist], page));
    await fixture.whenStable();
    fixture.detectChanges();

    findButton('Siguiente')?.click();

    httpMock
      .expectOne(`${apiUrl}?page=1&size=10`)
      .flush(checklistPage([checklist], { ...page, number: 1 }));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.textContent).toContain('Página 2 de 2');
  });

  it('muestra las bajas del backend con su resumen', async () => {
    await loadCases();

    expect(element.querySelectorAll('.offboarding-table tbody tr')).toHaveLength(1);
    expect(element.textContent).toContain('Total de bajas');
    expect(element.textContent).toContain('Ana Martínez');
    expect(element.textContent).toContain('Renuncia');
    expect(element.textContent).toContain('En progreso');
    expect(element.textContent).toContain('50%');
  });

  it('filtra las bajas por pestaña de estado', async () => {
    await loadCases();

    expect(element.querySelectorAll('.offboarding-table tbody tr')).toHaveLength(1);

    findButton('Completadas')?.click();
    fixture.detectChanges();

    expect(element.querySelectorAll('.offboarding-table tbody tr')).toHaveLength(0);
    expect(element.textContent).toContain('Ninguna baja coincide con ese estado');

    findButton('Todas')?.click();
    fixture.detectChanges();

    expect(element.querySelectorAll('.offboarding-table tbody tr')).toHaveLength(1);
    expect(element.textContent).not.toContain('Ninguna baja coincide con ese estado');
  });

  it('muestra un error cuando no se pueden cargar las bajas', async () => {
    httpMock.expectOne(`${apiUrl}?page=0&size=10`).flush(problem(500, 'Internal Server Error'), {
      status: 500,
      statusText: 'Internal Server Error',
    });

    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.textContent).toContain('No se pudieron cargar las bajas.');
  });

  it('muestra el estado vacío cuando no hay bajas registradas', async () => {
    await loadCases([]);

    expect(element.textContent).toContain('Aún no hay bajas registradas.');
  });

  describe('detalle', () => {
    it('ver detalles abre el panel con el motivo de baja y el avance', async () => {
      await loadCases();

      findButton('Ver detalles')?.click();
      fixture.detectChanges();

      expect(element.textContent).toContain('Detalle de la baja');
      expect(element.textContent).toContain('ana.martinez@pigco.com');
      expect(element.textContent).toContain('Departamento: Tecnología');
      expect(element.textContent).toContain('Renuncia');
      expect(element.textContent).toContain('Renuncia voluntaria.');
      expect(element.textContent).toContain('Pasos (1/2)');
      expect(element.textContent).toContain('En progreso');
    });

    it('completa un paso y refresca el checklist', async () => {
      await loadCases();

      findButton('Ver detalles')?.click();
      fixture.detectChanges();

      findButton('Completar')?.click();
      fixture.detectChanges();

      const request = httpMock.expectOne(
        `${apiUrl}/${checklist.id}/items/${checklist.items[1].id}`,
      );
      expect(request.request.method).toBe('PUT');
      expect(request.request.body).toEqual({ completed: true });

      request.flush({
        ...checklist.items[1],
        completed: true,
        completedAt: '2026-12-07T12:10:00Z',
      });

      httpMock.expectOne(`${apiUrl}/${checklist.id}`).flush({
        ...checklist,
        status: 'COMPLETED',
        items: checklist.items.map((item) => ({ ...item, completed: true })),
      });

      await fixture.whenStable();
      fixture.detectChanges();

      expect(element.textContent).toContain('Pasos (2/2)');
      expect(element.textContent).toContain('100%');
      expect(element.textContent).toContain('Completado');
    });

    it('marca como pendiente un paso ya completado', async () => {
      await loadCases();

      findButton('Ver detalles')?.click();
      fixture.detectChanges();

      findButton('Marcar pendiente')?.click();
      fixture.detectChanges();

      const request = httpMock.expectOne(
        `${apiUrl}/${checklist.id}/items/${checklist.items[0].id}`,
      );
      expect(request.request.body).toEqual({ completed: false });

      request.flush({ ...checklist.items[0], completed: false, completedAt: undefined });
      httpMock.expectOne(`${apiUrl}/${checklist.id}`).flush({
        ...checklist,
        status: 'PENDING',
        items: checklist.items.map((item) => ({ ...item, completed: false })),
      });

      await fixture.whenStable();
      fixture.detectChanges();

      expect(element.textContent).toContain('Pasos (0/2)');
    });

    it('muestra un mensaje claro cuando no hay permisos para actualizar (403)', async () => {
      await loadCases();

      findButton('Ver detalles')?.click();
      fixture.detectChanges();

      findButton('Completar')?.click();
      fixture.detectChanges();

      const request = httpMock.expectOne(
        `${apiUrl}/${checklist.id}/items/${checklist.items[1].id}`,
      );
      request.flush(problem(403, 'Forbidden'), { status: 403, statusText: 'Forbidden' });

      await fixture.whenStable();
      fixture.detectChanges();

      expect(element.textContent).toContain('No tienes permisos para consultar las bajas.');
    });

    it('cierra el panel de detalle', async () => {
      await loadCases();

      findButton('Ver detalles')?.click();
      fixture.detectChanges();

      element.querySelector<HTMLButtonElement>('[aria-label="Cerrar"]')?.click();
      fixture.detectChanges();

      expect(element.textContent).not.toContain('Detalle de la baja');
    });
  });
});
