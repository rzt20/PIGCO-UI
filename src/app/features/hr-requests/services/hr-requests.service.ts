import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import { environment } from '@env/environment';
import { sortByNewest, sortByOldest } from '@shared/utils';
import { AuthService } from '@core/auth/auth.service';
import {
  type HrRequest,
  type HrRequestDecisionRequest,
  type HrRequestFilters,
  type HrRequestPage,
  type HrRequestRequest,
} from '@features/hr-requests/models/hr-request.model';

@Injectable({
  providedIn: 'root',
})
export class HrRequestsService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  private readonly apiUrl = `${environment.apiUrl.replace(/\/$/, '')}/hr-requests`;

  canCreate(): boolean {
    return this.authService.getCurrentUser()?.role === 'COLLABORATOR';
  }

  canDecide(): boolean {
    const role = this.authService.getCurrentUser()?.role;

    return role === 'HUMAN_CAPITAL';
  }

  getRequests(filters: HrRequestFilters = {}): Observable<HrRequestPage> {
    let params = new HttpParams().set('page', Math.max(0, filters.page ?? 0));

    // Si no se especifica, se omite el parámetro para usar el default del backend.
    if (filters.size !== undefined) {
      params = params.set('size', Math.max(1, filters.size));
    }

    if (filters.type) {
      params = params.set('type', filters.type);
    }

    if (filters.status) {
      params = params.set('status', filters.status);
    }

    if (filters.sortDirection) {
      params = params.set('sortDirection', filters.sortDirection);
    }

    // El backend ya ordena por createdAt según sortDirection (DESC por defecto); se
    // asegura el mismo orden dentro de la página por si el backend no lo garantiza.
    const sortPage = filters.sortDirection === 'ASC' ? sortByOldest : sortByNewest;

    return this.http
      .get<HrRequestPage>(this.apiUrl, { params })
      .pipe(map((page) => ({ ...page, content: sortPage(page.content) })));
  }

  getRequestById(requestId: string): Observable<HrRequest> {
    return this.http.get<HrRequest>(`${this.apiUrl}/${requestId}`);
  }

  createRequest(body: HrRequestRequest): Observable<HrRequest> {
    return this.http.post<HrRequest>(this.apiUrl, body);
  }

  approveRequest(requestId: string, body?: HrRequestDecisionRequest): Observable<HrRequest> {
    return this.http.put<HrRequest>(`${this.apiUrl}/${requestId}/approve`, body ?? {});
  }

  rejectRequest(requestId: string, body?: HrRequestDecisionRequest): Observable<HrRequest> {
    return this.http.put<HrRequest>(`${this.apiUrl}/${requestId}/reject`, body ?? {});
  }
}
