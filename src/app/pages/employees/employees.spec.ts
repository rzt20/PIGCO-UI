import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { EmployeesService } from '@features/employees/services/employees.service';
import type {
  Employee,
  EmployeeCreated,
  EmployeeDeactivationRequest,
  EmployeeRequest,
  EmployeeUpdateRequest,
} from '@features/employees/models/employee.model';
import { Employees } from './employees';

// El backend solo devuelve empleados activos (GET /employees filtra a los dados de baja).
const EMPLOYEES: Employee[] = [
  {
    id: 'a1b2c3d4-0001-4000-8000-000000000001',
    fullName: 'Ana Martínez',
    email: 'ana.martinez@pigco.com',
    role: 'COLLABORATOR',
    phoneNumber: '2281234567',
    position: 'Desarrolladora frontend',
    department: 'Tecnología',
    active: true,
  },
  {
    id: 'a1b2c3d4-0001-4000-8000-000000000002',
    fullName: 'Carlos Hernández',
    email: 'carlos.hernandez@pigco.com',
    role: 'HUMAN_CAPITAL',
    position: 'Analista de Capital Humano (CCHH)',
    department: 'Capital Humano (CCHH)',
    active: true,
  },
];

describe('Employees', () => {
  let fixture: ComponentFixture<Employees>;
  let element: HTMLElement;

  // El servicio real consume el backend; se sustituye para que la prueba no
  // dependa del servidor. Los interruptores permiten simular errores por prueba.
  let detailStatus: number | null;
  let updateStatus: number | null;
  let deactivateStatus: number | null;
  let lastCreateRequest: EmployeeRequest | null;
  let lastUpdateRequest: EmployeeUpdateRequest | null;
  let lastDeactivationRequest: EmployeeDeactivationRequest | null;

  const findButton = (text: string): HTMLButtonElement | undefined =>
    Array.from(element.querySelectorAll('button')).find((button) =>
      button.textContent?.includes(text),
    );

  const setValue = (selector: string, value: string): void => {
    const control = element.querySelector<HTMLInputElement>(selector);

    if (control) {
      control.value = value;
      control.dispatchEvent(new Event('input'));
      control.dispatchEvent(new Event('blur'));
    }
  };

  const findEmployee = (employeeId: string): Employee =>
    EMPLOYEES.find((employee) => employee.id === employeeId) ?? EMPLOYEES[0];

  /** Abre el menú de acciones de la fila de un empleado (botón "..."). */
  const openActionsMenu = (employeeId: string): void => {
    element.querySelector<HTMLButtonElement>(`#actions-toggle-${employeeId}`)?.click();
  };

  const tableRowNames = (): string[] =>
    Array.from(element.querySelectorAll('tbody tr td:first-child')).map(
      (cell) => cell.textContent?.trim() ?? '',
    );

  beforeEach(async () => {
    detailStatus = null;
    updateStatus = null;
    deactivateStatus = null;
    lastCreateRequest = null;
    lastUpdateRequest = null;
    lastDeactivationRequest = null;

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Employees],
      providers: [
        {
          provide: EmployeesService,
          useValue: {
            getEmployees: () =>
              of({
                content: EMPLOYEES,
                page: { number: 0, size: 1000, totalElements: EMPLOYEES.length, totalPages: 1 },
              }),
            getEmployeeById: (employeeId: string) => {
              const errorStatus = detailStatus;

              if (errorStatus !== null) {
                return throwError(
                  () => new HttpErrorResponse({ status: errorStatus, statusText: 'Error' }),
                );
              }

              return of({
                ...findEmployee(employeeId),
                position: 'Detalle consultado al servidor',
              });
            },
            createEmployee: (request: EmployeeRequest) => {
              lastCreateRequest = request;

              const created = {
                ...EMPLOYEES[0],
                ...request,
                temporaryPassword: 'Temporal-1234',
              } as EmployeeCreated;

              return of(created);
            },
            updateEmployee: (employeeId: string, request: EmployeeUpdateRequest) => {
              lastUpdateRequest = request;

              const errorStatus = updateStatus;

              if (errorStatus !== null) {
                return throwError(
                  () => new HttpErrorResponse({ status: errorStatus, statusText: 'Error' }),
                );
              }

              return of({ ...findEmployee(employeeId), ...request });
            },
            deactivateEmployee: (employeeId: string, request: EmployeeDeactivationRequest) => {
              lastDeactivationRequest = request;

              const errorStatus = deactivateStatus;

              if (errorStatus !== null) {
                return throwError(
                  () => new HttpErrorResponse({ status: errorStatus, statusText: 'Error' }),
                );
              }

              return of({
                ...findEmployee(employeeId),
                active: false,
                deactivationReasonType: request.reasonType,
                deactivationReasonDetail: request.reasonDetail,
              });
            },
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Employees);
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('muestra el directorio en vista de tabla', () => {
    expect(tableRowNames()).toEqual(['Ana Martínez', 'Carlos Hernández']);
  });

  describe('búsqueda y filtros', () => {
    it('busca por nombre, correo y puesto', async () => {
      setValue('input[type="search"]', 'carlos');
      await fixture.whenStable();

      expect(tableRowNames()).toEqual(['Carlos Hernández']);
    });

    it('filtra por departamento', async () => {
      const select = element.querySelector<HTMLSelectElement>(
        'select[aria-label="Filtrar por departamento"]',
      );

      if (select) {
        select.value = 'Tecnología';
        select.dispatchEvent(new Event('change'));
      }

      await fixture.whenStable();

      expect(tableRowNames()).toEqual(['Ana Martínez']);
    });

    it('filtra por rol', async () => {
      const select = element.querySelector<HTMLSelectElement>(
        'select[aria-label="Filtrar por rol"]',
      );

      if (select) {
        select.value = 'HUMAN_CAPITAL';
        select.dispatchEvent(new Event('change'));
      }

      await fixture.whenStable();

      expect(tableRowNames()).toEqual(['Carlos Hernández']);
    });

    it('ordena por nombre descendente', async () => {
      const select = element.querySelector<HTMLSelectElement>(
        'select[aria-label="Ordenar empleados"]',
      );

      if (select) {
        select.value = 'name-desc';
        select.dispatchEvent(new Event('change'));
      }

      await fixture.whenStable();

      expect(tableRowNames()).toEqual(['Carlos Hernández', 'Ana Martínez']);
    });

    it('"Limpiar filtros" restablece búsqueda y filtros', async () => {
      setValue('input[type="search"]', 'carlos');
      await fixture.whenStable();

      expect(tableRowNames()).toEqual(['Carlos Hernández']);

      findButton('Limpiar filtros')?.click();
      await fixture.whenStable();

      expect(tableRowNames()).toEqual(['Ana Martínez', 'Carlos Hernández']);
    });
  });

  describe('menú de acciones', () => {
    it('se abre con el botón "..." y se cierra con Escape', async () => {
      openActionsMenu(EMPLOYEES[0].id);
      await fixture.whenStable();

      expect(element.querySelector('.employee-actions-menu')).not.toBeNull();

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await fixture.whenStable();

      expect(element.querySelector('.employee-actions-menu')).toBeNull();
    });
  });

  describe('dar de baja', () => {
    const openDeactivationModal = async (): Promise<void> => {
      openActionsMenu(EMPLOYEES[0].id);
      await fixture.whenStable();

      findButton('Dar de baja')?.click();
      await fixture.whenStable();
    };

    const selectReason = async (value: string): Promise<void> => {
      const select = element.querySelector<HTMLSelectElement>('#deactivation-reason-type');

      if (select) {
        select.value = value;
        select.dispatchEvent(new Event('change'));
      }

      await fixture.whenStable();
    };

    it('pide el motivo de baja y quita al empleado del directorio al confirmar', async () => {
      await openDeactivationModal();

      expect(element.textContent).toContain('Dar de baja empleado');

      // Sin motivo seleccionado no debe poder enviarse.
      findButton('Dar de baja')?.click();
      await fixture.whenStable();

      expect(lastDeactivationRequest).toBeNull();
      expect(element.querySelector('.modal.show')).not.toBeNull();

      await selectReason('RESIGNATION');
      setValue('#deactivation-reason-detail', 'Renuncia voluntaria.');

      findButton('Dar de baja')?.click();
      await fixture.whenStable();

      expect(lastDeactivationRequest).toMatchObject({
        reasonType: 'RESIGNATION',
        reasonDetail: 'Renuncia voluntaria.',
      });
      expect(element.querySelector('.modal.show')).toBeNull();
      expect(tableRowNames()).toEqual(['Carlos Hernández']);
      expect(element.textContent).toContain('Se dio de baja a Ana Martínez.');
    });

    it('muestra un error cuando el empleado ya estaba dado de baja (409)', async () => {
      deactivateStatus = 409;

      await openDeactivationModal();
      await selectReason('TERMINATION');

      findButton('Dar de baja')?.click();
      await fixture.whenStable();

      expect(element.textContent).toContain('El empleado ya estaba dado de baja.');
    });

    it('cancelar no modifica al empleado', async () => {
      await openDeactivationModal();

      findButton('Cancelar')?.click();
      await fixture.whenStable();

      expect(lastDeactivationRequest).toBeNull();
      expect(tableRowNames()).toEqual(['Ana Martínez', 'Carlos Hernández']);
    });
  });

  describe('detalle', () => {
    beforeEach(async () => {
      openActionsMenu(EMPLOYEES[0].id);
      await fixture.whenStable();
    });

    it('ver perfil consulta el detalle y muestra los datos del servidor', async () => {
      findButton('Ver perfil')?.click();
      await fixture.whenStable();

      expect(element.textContent).toContain('Perfil del empleado');
      expect(element.textContent).toContain('Detalle consultado al servidor');
    });

    it('muestra un aviso cuando el empleado ya no existe (404)', async () => {
      detailStatus = 404;

      findButton('Ver perfil')?.click();
      await fixture.whenStable();

      expect(element.textContent).toContain('No se encontró al empleado.');
    });

    it('muestra el perfil en un modal que solo se cierra con la X o Cerrar', async () => {
      findButton('Ver perfil')?.click();
      await fixture.whenStable();

      expect(element.querySelector('.modal.show')).not.toBeNull();

      element.querySelector<HTMLElement>('.modal.show')?.click();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await fixture.whenStable();

      expect(element.querySelector('.modal.show')).not.toBeNull();

      findButton('Cerrar')?.click();
      await fixture.whenStable();

      expect(element.querySelector('.modal.show')).toBeNull();
    });
  });

  describe('registro', () => {
    it('no habilita el registro hasta completar los datos obligatorios', async () => {
      findButton('Nuevo empleado')?.click();
      await fixture.whenStable();

      expect(findButton('Registrar empleado')?.disabled).toBe(true);

      setValue('#employee-name', 'Mariana Solís Vega');
      await fixture.whenStable();

      expect(findButton('Registrar empleado')?.disabled).toBe(true);

      setValue('#employee-email', 'mariana.solis@pigco.com');
      await fixture.whenStable();

      expect(findButton('Registrar empleado')?.disabled).toBe(false);
    });

    it('el formulario es un modal que solo se cierra con la X o Cancelar', async () => {
      findButton('Nuevo empleado')?.click();
      await fixture.whenStable();

      expect(element.querySelector('.modal.show')).not.toBeNull();

      element.querySelector<HTMLElement>('.modal.show')?.click();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await fixture.whenStable();

      expect(element.querySelector('#employee-name')).not.toBeNull();

      findButton('Cancelar')?.click();
      await fixture.whenStable();

      expect(element.querySelector('#employee-name')).toBeNull();
    });

    it('registra el empleado y muestra la contraseña temporal', async () => {
      findButton('Nuevo empleado')?.click();
      await fixture.whenStable();

      setValue('#employee-name', 'Mariana Solís Vega');
      setValue('#employee-email', 'mariana.solis@pigco.com');
      await fixture.whenStable();

      findButton('Registrar empleado')?.click();
      await fixture.whenStable();

      expect(lastCreateRequest).toMatchObject({
        fullName: 'Mariana Solís Vega',
        email: 'mariana.solis@pigco.com',
        role: 'COLLABORATOR',
      });
      expect(element.textContent).toContain('Empleado registrado correctamente');
      expect(element.querySelector('.modal.show')).not.toBeNull();
      expect(element.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe(
        'Temporal-1234',
      );
    });
  });

  describe('edición', () => {
    beforeEach(async () => {
      openActionsMenu(EMPLOYEES[0].id);
      await fixture.whenStable();
    });

    it('abre el formulario precargado y guarda los cambios', async () => {
      findButton('Editar')?.click();
      await fixture.whenStable();

      expect(element.textContent).toContain('Editar empleado');

      const nameInput = element.querySelector<HTMLInputElement>('#employee-name');

      expect(nameInput?.value).toBe('Ana Martínez');

      setValue('#employee-name', 'Ana Martínez López');
      await fixture.whenStable();

      findButton('Guardar cambios')?.click();
      await fixture.whenStable();

      expect(lastUpdateRequest).toMatchObject({
        fullName: 'Ana Martínez López',
        email: 'ana.martinez@pigco.com',
        role: 'COLLABORATOR',
      });
      expect(element.textContent).toContain('Se actualizó la información de Ana Martínez López.');
      expect(element.querySelector('#employee-name')).toBeNull();
    });

    it('muestra el error de correo en uso al actualizar (409)', async () => {
      updateStatus = 409;

      findButton('Editar')?.click();
      await fixture.whenStable();

      findButton('Guardar cambios')?.click();
      await fixture.whenStable();

      expect(element.textContent).toContain('Ya existe un empleado con ese correo electrónico.');
    });

    it('muestra el error cuando el empleado ya no existe (404)', async () => {
      updateStatus = 404;

      findButton('Editar')?.click();
      await fixture.whenStable();

      findButton('Guardar cambios')?.click();
      await fixture.whenStable();

      expect(element.textContent).toContain('El empleado ya no existe.');
    });
  });

  describe('carga completa del directorio', () => {
    const makeEmployee = (id: string): Employee => ({
      ...EMPLOYEES[0],
      id,
      fullName: `Empleado ${id}`,
    });

    /** Crea un componente aparte con su propio mock de `getEmployees` (paginado). */
    const createWithPages = async (
      getEmployees: (filters?: {
        page?: number;
        size?: number;
      }) => ReturnType<EmployeesService['getEmployees']>,
    ): Promise<ComponentFixture<Employees>> => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [Employees],
        providers: [{ provide: EmployeesService, useValue: { getEmployees } }],
      }).compileComponents();

      const localFixture = TestBed.createComponent(Employees);
      await localFixture.whenStable();

      return localFixture;
    };

    it('pagina hasta traer todos los empleados cuando el total supera una sola página', async () => {
      const pageContents = [
        Array.from({ length: 200 }, (unused, index) => makeEmployee(`p0-${index}`)),
        Array.from({ length: 30 }, (unused, index) => makeEmployee(`p1-${index}`)),
      ];
      const totalElements = 230;
      const requestedPages: (number | undefined)[] = [];

      const localFixture = await createWithPages((filters) => {
        const pageNumber = filters?.page ?? 0;
        requestedPages.push(filters?.page);

        return of({
          content: pageContents[pageNumber] ?? [],
          page: { number: pageNumber, size: 200, totalElements, totalPages: 2 },
        });
      });

      expect(requestedPages).toEqual([0, 1]);
      expect(localFixture.componentInstance.employees().length).toBe(totalElements);
      expect(localFixture.componentInstance.isDirectoryTruncated()).toBe(false);
    });

    it('avisa que el directorio está truncado si se agota el resguardo de páginas', async () => {
      // Simula un backend inconsistente que siempre reporta un total mucho mayor
      // al que realmente llega a entregar: el resguardo debe detener la paginación.
      let callCount = 0;

      const localFixture = await createWithPages((filters) => {
        const pageNumber = filters?.page ?? 0;
        callCount++;

        return of({
          content: [makeEmployee(`p${pageNumber}`)],
          page: { number: pageNumber, size: 1, totalElements: 1_000_000, totalPages: 1_000_000 },
        });
      });

      expect(callCount).toBeGreaterThan(1);
      expect(callCount).toBeLessThan(1000);
      expect(localFixture.componentInstance.isDirectoryTruncated()).toBe(true);
    });
  });
});
