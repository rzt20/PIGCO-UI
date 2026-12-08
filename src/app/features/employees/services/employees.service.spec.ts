import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import type {
  Employee,
  EmployeeCreated,
  EmployeeDeactivationRequest,
  EmployeePage,
  EmployeeRequest,
  EmployeeUpdateRequest,
} from '@features/employees/models/employee.model';
import { EmployeesService } from './employees.service';

describe('EmployeesService', () => {
  let service: EmployeesService;
  let httpMock: HttpTestingController;

  const apiUrl = `${environment.apiUrl}/employees`;

  const employeeResource: Employee = {
    id: 'a1b2c3d4-0001-4000-8000-000000000001',
    fullName: 'Ana Martínez',
    email: 'ana.martinez@pigco.com',
    phoneNumber: '2281234567',
    position: 'Desarrolladora frontend',
    department: 'Tecnología',
    role: 'COLLABORATOR',
    active: true,
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(EmployeesService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('lista los empleados con paginación (GET /employees)', async () => {
    const page: EmployeePage = {
      content: [employeeResource],
      page: { number: 0, size: 100, totalElements: 1, totalPages: 1 },
    };

    const response = firstValueFrom(service.getEmployees());
    const request = httpMock.expectOne(`${apiUrl}?page=0&size=100`);
    expect(request.request.method).toBe('GET');
    request.flush(page);

    await expect(response).resolves.toEqual(page);
  });

  it('permite excluir al usuario autenticado (GET /employees?excludeSelf=true)', async () => {
    const page: EmployeePage = {
      content: [],
      page: { number: 0, size: 100, totalElements: 0, totalPages: 0 },
    };

    const response = firstValueFrom(service.getEmployees({ excludeSelf: true }));
    const request = httpMock.expectOne(`${apiUrl}?page=0&size=100&excludeSelf=true`);
    expect(request.request.method).toBe('GET');
    request.flush(page);

    await expect(response).resolves.toEqual(page);
  });

  it('consulta el detalle de un empleado (GET /employees/{id})', async () => {
    const response = firstValueFrom(service.getEmployeeById(employeeResource.id));
    const request = httpMock.expectOne(`${apiUrl}/${employeeResource.id}`);
    expect(request.request.method).toBe('GET');
    request.flush(employeeResource);

    await expect(response).resolves.toEqual(employeeResource);
  });

  it('propaga el ProblemDetail cuando el empleado no existe (404)', async () => {
    const response = firstValueFrom(service.getEmployeeById('empleado-inexistente'));
    const request = httpMock.expectOne(`${apiUrl}/empleado-inexistente`);
    request.flush(
      {
        type: 'about:blank',
        title: 'Resource not found',
        status: 404,
        detail: 'Employee not found',
      },
      { status: 404, statusText: 'Not Found' },
    );

    await expect(response).rejects.toMatchObject({ status: 404 });
  });

  it('registra un empleado y devuelve la contraseña temporal (POST /employees)', async () => {
    const body: EmployeeRequest = {
      fullName: 'Ana Martínez',
      email: 'ana.martinez@pigco.com',
      role: 'COLLABORATOR',
    };
    const created: EmployeeCreated = { ...employeeResource, temporaryPassword: 'Temporal-1234' };

    const response = firstValueFrom(service.createEmployee(body));
    const request = httpMock.expectOne(apiUrl);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(body);
    request.flush(created, { status: 201, statusText: 'Created' });

    await expect(response).resolves.toEqual(created);
  });

  it('actualiza un empleado (PUT /employees/{id})', async () => {
    const body: EmployeeUpdateRequest = {
      fullName: 'Ana Martínez López',
      email: 'ana.martinez@pigco.com',
      role: 'HUMAN_CAPITAL',
    };

    const response = firstValueFrom(service.updateEmployee(employeeResource.id, body));
    const request = httpMock.expectOne(`${apiUrl}/${employeeResource.id}`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual(body);
    request.flush({ ...employeeResource, ...body });

    await expect(response).resolves.toMatchObject({ fullName: 'Ana Martínez López' });
  });

  it('da de baja a un empleado (PUT /employees/{id}/deactivate)', async () => {
    const body: EmployeeDeactivationRequest = {
      reasonType: 'RESIGNATION',
      reasonDetail: 'Renuncia voluntaria.',
    };

    const response = firstValueFrom(service.deactivateEmployee(employeeResource.id, body));
    const request = httpMock.expectOne(`${apiUrl}/${employeeResource.id}/deactivate`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual(body);
    request.flush({ ...employeeResource, active: false, ...body });

    await expect(response).resolves.toMatchObject({ active: false });
  });

  it('propaga el conflicto de correo en uso (409)', async () => {
    const response = firstValueFrom(
      service.updateEmployee(employeeResource.id, {
        fullName: 'Ana Martínez',
        email: 'carlos.hernandez@pigco.com',
      }),
    );
    const request = httpMock.expectOne(`${apiUrl}/${employeeResource.id}`);
    request.flush(
      { type: 'about:blank', title: 'Conflict', status: 409, detail: 'Email already in use' },
      { status: 409, statusText: 'Conflict' },
    );

    await expect(response).rejects.toMatchObject({ status: 409 });
  });
});
