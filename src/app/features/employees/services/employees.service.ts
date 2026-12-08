import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import { environment } from '@env/environment';
import type {
  Employee,
  EmployeeCreated,
  EmployeeDeactivationRequest,
  EmployeeFilters,
  EmployeePage,
  EmployeeRequest,
  EmployeeUpdateRequest,
} from '@features/employees/models/employee.model';

@Injectable({
  providedIn: 'root',
})
export class EmployeesService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/employees`;

  getEmployees(filters?: EmployeeFilters): Observable<EmployeePage> {
    const queryParams: Record<string, string | number | boolean> = {
      page: filters?.page ?? 0,
      size: filters?.size ?? 100,
    };

    if (filters?.excludeSelf !== undefined) {
      queryParams['excludeSelf'] = filters.excludeSelf;
    }

    return this.http.get<EmployeePage>(this.apiUrl, { params: queryParams });
  }

  getEmployeeById(employeeId: string): Observable<Employee> {
    return this.http.get<Employee>(`${this.apiUrl}/${employeeId}`);
  }

  createEmployee(employee: EmployeeRequest): Observable<EmployeeCreated> {
    return this.http.post<EmployeeCreated>(this.apiUrl, employee);
  }

  updateEmployee(employeeId: string, employee: EmployeeUpdateRequest): Observable<Employee> {
    return this.http.put<Employee>(`${this.apiUrl}/${employeeId}`, employee);
  }

  /** Baja formal del empleado (preserva su historial); no tiene operación inversa. */
  deactivateEmployee(
    employeeId: string,
    request: EmployeeDeactivationRequest,
  ): Observable<Employee> {
    return this.http.put<Employee>(`${this.apiUrl}/${employeeId}/deactivate`, request);
  }
}
