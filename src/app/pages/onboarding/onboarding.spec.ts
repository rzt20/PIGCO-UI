import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthService, type AuthUser } from '@core/auth/auth.service';
import { environment } from '@env/environment';
import type { Employee, EmployeePage, UserRole } from '@features/employees/models/employee.model';
import type { Checklist, ChecklistPage } from '@features/onboarding/models/onboarding.model';
import { vi } from 'vitest';
import { Onboarding } from './onboarding';

describe('Onboarding', () => {
  let fixture: ComponentFixture<Onboarding>;
  let element: HTMLElement;
  let httpMock: HttpTestingController;

  const apiUrl = `${environment.apiUrl}/onboarding/checklists`;
  const employeesUrl = `${environment.apiUrl}/employees`;
  const selectableEmployeesUrl = `${employeesUrl}?page=0&size=100&excludeSelf=true`;

  const employee: Employee = {
    id: 'a1b2c3d4-0002-4000-8000-000000000002',
    fullName: 'Ana Martínez',
    email: 'ana.martinez@pigco.com',
    position: 'Desarrolladora frontend',
    department: 'Tecnología',
    role: 'COLLABORATOR',
    active: true,
  };

  const secondEmployee: Employee = {
    id: 'a1b2c3d4-0005-4000-8000-000000000005',
    fullName: 'Carlos Hernández',
    email: 'carlos.hernandez@pigco.com',
    position: 'Analista de datos',
    department: 'Datos',
    role: 'COLLABORATOR',
    active: true,
  };

  const checklist: Checklist = {
    id: 'a1b2c3d4-0001-4000-8000-000000000001',
    employee,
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

  const checklistPage = (
    content: Checklist[],
    page: ChecklistPage['page'] = {
      number: 0,
      size: 10,
      totalElements: content.length,
      totalPages: 1,
    },
  ): ChecklistPage => ({ content, page });

  const employeePage = (content: Employee[]): EmployeePage => ({
    content,
    page: { number: 0, size: 100, totalElements: content.length, totalPages: 1 },
  });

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

  const creationModal = (): HTMLElement | null =>
    element.querySelector<HTMLElement>('[aria-labelledby="new-onboarding-title"]');

  const loadProcesses = async (content: Checklist[] = [checklist]): Promise<void> => {
    httpMock.expectOne(`${apiUrl}?page=0&size=10`).flush(checklistPage(content));
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const openForm = async (employees: Employee[] = [secondEmployee]): Promise<void> => {
    findButton('Nueva incorporación')?.click();
    fixture.detectChanges();

    const employeesRequest = httpMock.match(selectableEmployeesUrl);

    if (employeesRequest.length > 0) {
      employeesRequest[0].flush(employeePage(employees));
      await fixture.whenStable();
      fixture.detectChanges();
    }
  };

  const selectEmployee = (id: string): void => {
    const select = creationModal()?.querySelector<HTMLSelectElement>('#employee-id');

    if (!select) {
      throw new Error('No se encontró el selector de colaborador.');
    }

    select.value = id;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };

  const createUser = (role: UserRole): AuthUser => ({
    fullName: 'Laura Gutiérrez',
    email: 'laura.gutierrez@pigco.com',
    role,
    mustChangePassword: false,
  });

  const createFixture = async (role: UserRole = 'HUMAN_CAPITAL'): Promise<void> => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Onboarding],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { getCurrentUser: () => createUser(role) } },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Onboarding);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await createFixture();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create', async () => {
    await loadProcesses();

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

  it('muestra los procesos del backend con su resumen', async () => {
    await loadProcesses();

    expect(element.querySelectorAll('.onboarding-table tbody tr')).toHaveLength(1);
    expect(element.textContent).toContain('Total de procesos');
    expect(element.textContent).toContain('Ana Martínez');
    expect(element.textContent).toContain('En progreso');
    expect(element.textContent).toContain('50%');
  });

  it('muestra todos los procesos juntos en una sola tabla cuando la pestaña es "Todos"', async () => {
    await loadProcesses([
      { ...checklist, id: 'completed', status: 'COMPLETED' },
      { ...checklist, id: 'in-progress', status: 'IN_PROGRESS' },
      { ...checklist, id: 'pending', status: 'PENDING' },
    ]);

    expect(element.querySelectorAll('.onboarding-table')).toHaveLength(1);
    expect(element.querySelectorAll('.onboarding-table tbody tr')).toHaveLength(3);
  });

  it('filtra los procesos por pestaña de estado', async () => {
    await loadProcesses();

    expect(element.querySelectorAll('.onboarding-table tbody tr')).toHaveLength(1);

    findButton('Completados')?.click();
    fixture.detectChanges();

    expect(element.querySelectorAll('.onboarding-table tbody tr')).toHaveLength(0);
    expect(element.textContent).toContain('Ningún proceso coincide con ese estado');

    findButton('Todos')?.click();
    fixture.detectChanges();

    expect(element.querySelectorAll('.onboarding-table tbody tr')).toHaveLength(1);
    expect(element.textContent).not.toContain('Ningún proceso coincide con ese estado');
  });

  it('muestra un error cuando no se pueden cargar los procesos', async () => {
    httpMock.expectOne(`${apiUrl}?page=0&size=10`).flush(problem(500, 'Internal Server Error'), {
      status: 500,
      statusText: 'Internal Server Error',
    });

    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.textContent).toContain('No se pudieron cargar los procesos de incorporación.');
  });

  describe('creación', () => {
    const created: Checklist = {
      id: 'a1b2c3d4-0006-4000-8000-000000000006',
      employee: secondEmployee,
      status: 'PENDING',
      items: [],
    };

    it('abre un modal centrado en pantalla sin abrir una página nueva', async () => {
      const openSpy = vi.spyOn(window, 'open');

      await loadProcesses();
      await openForm([secondEmployee]);

      const modal = creationModal();

      expect(modal).not.toBeNull();
      expect(
        modal?.querySelector('.modal-dialog')?.classList.contains('modal-dialog-centered'),
      ).toBe(true);
      expect(element.querySelector('.modal-backdrop')).not.toBeNull();
      expect(modal?.textContent).toContain('Nueva incorporación');
      expect(modal?.querySelector('[aria-label="Cerrar"]')).not.toBeNull();
      expect(findButton('Cancelar')).not.toBeNull();
      expect(openSpy).not.toHaveBeenCalled();
    });

    it('muestra solo el nombre del colaborador en el selector', async () => {
      await loadProcesses();
      await openForm([secondEmployee]);

      const options = creationModal()?.querySelectorAll<HTMLOptionElement>('#employee-id option');
      const employeeOption = Array.from(options ?? []).find(
        (option) => option.value === secondEmployee.id,
      );

      expect(employeeOption?.textContent?.trim()).toBe('Carlos Hernández');
      expect(employeeOption?.textContent).not.toContain(secondEmployee.email);
      expect(employeeOption?.textContent).not.toContain(secondEmployee.position);
    });

    it('no habilita el guardado ni envía la petición sin seleccionar un colaborador', async () => {
      await loadProcesses();
      await openForm([]);

      expect(creationModal()?.querySelector('#employee-id')).not.toBeNull();

      const save = findButton('Guardar incorporación');

      expect(save?.disabled).toBe(true);

      save?.click();
      fixture.detectChanges();

      httpMock.expectNone(apiUrl);
    });

    it('crea el proceso con el empleado seleccionado y actualiza el listado sin recargar la página', async () => {
      await loadProcesses();
      await openForm([secondEmployee]);
      selectEmployee(secondEmployee.id);

      findButton('Guardar incorporación')?.click();
      fixture.detectChanges();

      const request = httpMock.expectOne(apiUrl);
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({ employeeId: secondEmployee.id });

      request.flush(created, { status: 201, statusText: 'Created' });
      await fixture.whenStable();
      fixture.detectChanges();

      expect(creationModal()).toBeNull();
      expect(element.textContent).toContain('El proceso de incorporación se creó correctamente.');
      expect(element.querySelectorAll('.onboarding-table tbody tr')).toHaveLength(2);
      expect(element.textContent).toContain('Carlos Hernández');
      httpMock.expectNone(`${apiUrl}?page=0&size=10`);
    });

    it('deshabilita el guardado durante la petición e ignora envíos duplicados', async () => {
      await loadProcesses();
      await openForm([secondEmployee]);
      selectEmployee(secondEmployee.id);

      const save = findButton('Guardar incorporación');

      if (!save) {
        throw new Error('No se encontró el botón de guardado.');
      }

      save.click();
      save.click();
      fixture.detectChanges();

      const requests = httpMock
        .match(apiUrl)
        .filter((request) => request.request.method === 'POST');

      expect(requests).toHaveLength(1);
      expect(save.disabled).toBe(true);

      requests[0].flush(created, { status: 201, statusText: 'Created' });
      await fixture.whenStable();
      fixture.detectChanges();
    });

    it('muestra el error del backend y conserva los datos introducidos para reintentar', async () => {
      await loadProcesses();
      await openForm([secondEmployee]);
      selectEmployee(secondEmployee.id);

      findButton('Guardar incorporación')?.click();
      fixture.detectChanges();

      httpMock.expectOne(apiUrl).flush(problem(409, 'Conflict'), {
        status: 409,
        statusText: 'Conflict',
      });
      await fixture.whenStable();
      fixture.detectChanges();

      expect(creationModal()).not.toBeNull();
      expect(creationModal()?.textContent).toContain(
        'Ya existe un proceso para ese colaborador o la operación no es posible en el estado actual.',
      );
      expect(creationModal()?.querySelector<HTMLSelectElement>('#employee-id')?.value).toBe(
        secondEmployee.id,
      );
      expect(findButton('Guardar incorporación')?.disabled).toBe(false);

      findButton('Guardar incorporación')?.click();
      fixture.detectChanges();

      const retry = httpMock.expectOne(apiUrl);
      expect(retry.request.body).toEqual({ employeeId: secondEmployee.id });
      retry.flush(created, { status: 201, statusText: 'Created' });
      await fixture.whenStable();
      fixture.detectChanges();
    });

    it('cierra el modal con Cancelar y limpia el formulario', async () => {
      await loadProcesses();
      await openForm([secondEmployee]);
      selectEmployee(secondEmployee.id);

      findButton('Cancelar')?.click();
      fixture.detectChanges();

      expect(creationModal()).toBeNull();

      await openForm([secondEmployee]);
      expect(creationModal()?.querySelector<HTMLSelectElement>('#employee-id')?.value).toBe('');
    });

    it('solo se cierra con la cruz o Cancelar, no con el fondo ni Escape', async () => {
      await loadProcesses();

      await openForm([secondEmployee]);
      creationModal()?.querySelector<HTMLButtonElement>('[aria-label="Cerrar"]')?.click();
      fixture.detectChanges();
      expect(creationModal()).toBeNull();

      await openForm([secondEmployee]);
      creationModal()?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      creationModal()?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
      fixture.detectChanges();
      expect(creationModal()).not.toBeNull();

      findButton('Cancelar')?.click();
      fixture.detectChanges();
      expect(creationModal()).toBeNull();
    });

    it('muestra un error si no se pueden cargar los colaboradores y permite reintentar', async () => {
      await loadProcesses();

      findButton('Nueva incorporación')?.click();
      fixture.detectChanges();

      httpMock.expectOne(selectableEmployeesUrl).flush(problem(500, 'Internal Server Error'), {
        status: 500,
        statusText: 'Internal Server Error',
      });

      await fixture.whenStable();
      fixture.detectChanges();

      expect(element.textContent).toContain('No se pudieron cargar los colaboradores.');

      findButton('Reintentar')?.click();
      fixture.detectChanges();

      httpMock.expectOne(selectableEmployeesUrl).flush(employeePage([secondEmployee]));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(element.textContent).toContain('Carlos Hernández');
    });

    it('no vuelve a pedir los colaboradores al reabrir el modal', async () => {
      await loadProcesses();
      await openForm([secondEmployee]);

      findButton('Cancelar')?.click();
      fixture.detectChanges();

      await openForm([secondEmployee]);

      expect(creationModal()).not.toBeNull();
      httpMock.expectNone(selectableEmployeesUrl);
    });

    it('ignora un nuevo reintento mientras la carga de colaboradores sigue en curso', async () => {
      await loadProcesses();

      findButton('Nueva incorporación')?.click();
      fixture.detectChanges();

      httpMock.expectOne(selectableEmployeesUrl).flush(problem(500, 'Internal Server Error'), {
        status: 500,
        statusText: 'Internal Server Error',
      });

      await fixture.whenStable();
      fixture.detectChanges();

      const retry = findButton('Reintentar');
      retry?.click();
      retry?.click();
      fixture.detectChanges();

      const requests = httpMock.match(selectableEmployeesUrl);
      expect(requests).toHaveLength(1);

      requests[0].flush(employeePage([secondEmployee]));
      await fixture.whenStable();
      fixture.detectChanges();
    });
  });

  describe('gestión', () => {
    it('ver detalles abre el panel con la información del colaborador', async () => {
      await loadProcesses();

      findButton('Ver detalles')?.click();
      fixture.detectChanges();

      expect(element.textContent).toContain('Detalle de la incorporación');
      expect(element.textContent).toContain('ana.martinez@pigco.com');
      expect(element.textContent).toContain('Departamento: Tecnología');
      expect(element.textContent).toContain('Actividades (1/2)');
      expect(element.textContent).toContain('En progreso');
    });

    it('no habilita Guardar actividad hasta escribir el título', async () => {
      await loadProcesses();

      findButton('Ver detalles')?.click();
      fixture.detectChanges();
      findButton('Agregar actividad')?.click();
      fixture.detectChanges();

      expect(findButton('Guardar actividad')?.disabled).toBe(true);

      const title = element.querySelector<HTMLInputElement>('#task-title');

      if (!title) {
        throw new Error('No se encontró el título de la actividad.');
      }

      title.value = 'Entregar documentación';
      title.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(findButton('Guardar actividad')?.disabled).toBe(false);
    });

    it('marca una actividad como completada y refresca el checklist', async () => {
      await loadProcesses();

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
        completedAt: '2026-11-11T10:00:00Z',
      });

      httpMock.expectOne(`${apiUrl}/${checklist.id}`).flush({
        ...checklist,
        status: 'COMPLETED',
        items: checklist.items.map((item) => ({ ...item, completed: true })),
      });

      await fixture.whenStable();
      fixture.detectChanges();

      expect(element.textContent).toContain('La actividad se marcó como completada.');
      expect(element.textContent).toContain('Actividades (2/2)');
      expect(element.textContent).toContain('100%');
      expect(element.textContent).toContain('Completado');
    });

    it('muestra un mensaje claro cuando no hay permisos para completar (403)', async () => {
      await loadProcesses();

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

      expect(element.textContent).toContain('No tienes permisos para gestionar este proceso.');
    });

    it('cierra el panel de gestión', async () => {
      await loadProcesses();

      findButton('Ver detalles')?.click();
      fixture.detectChanges();

      element.querySelector<HTMLButtonElement>('[aria-label="Cerrar"]')?.click();
      fixture.detectChanges();

      expect(element.textContent).not.toContain('Detalle de la incorporación');
    });
  });

  describe('colaborador', () => {
    beforeEach(async () => {
      await createFixture('COLLABORATOR');
    });

    it('muestra su propio proceso y oculta las acciones de gestión', async () => {
      await loadProcesses();

      expect(element.querySelectorAll('.onboarding-table tbody tr')).toHaveLength(1);
      expect(element.textContent).toContain('Ana Martínez');
      expect(findButton('Nueva incorporación')).toBeUndefined();

      findButton('Ver detalles')?.click();
      fixture.detectChanges();

      expect(element.textContent).toContain('Detalle de la incorporación');
      expect(findButton('Completar')).toBeUndefined();
    });

    it('muestra el estado vacío cuando no tiene proceso asignado', async () => {
      await loadProcesses([]);

      expect(element.querySelectorAll('.onboarding-table tbody tr')).toHaveLength(0);
      expect(element.textContent).toContain('Consulta el estado de tu proceso de incorporación.');
      expect(element.textContent).toContain('Aún no tienes un proceso de incorporación asignado.');
    });
  });
});
