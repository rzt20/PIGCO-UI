import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import { environment } from '@env/environment';
import type {
  OffboardingChecklist,
  OffboardingChecklistItem,
  OffboardingChecklistItemRequest,
  OffboardingChecklistPage,
} from '@features/offboarding/models/offboarding.model';

/**
 * Cliente HTTP del módulo de Offboarding.
 *
 * Contrato: `open-api/open-api.yaml` → `/offboarding/checklists`. El backend crea el
 * checklist automáticamente al dar de baja a un empleado (ver `EmployeesService.deactivateEmployee`);
 * este cliente solo consulta y da seguimiento a sus pasos.
 */
@Injectable({
  providedIn: 'root',
})
export class OffboardingService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/offboarding/checklists`;

  /** GET /offboarding/checklists */
  getChecklists(page = 0, size = 100): Observable<OffboardingChecklistPage> {
    return this.http.get<OffboardingChecklistPage>(this.apiUrl, {
      params: { page, size },
    });
  }

  /** GET /offboarding/checklists/{checklistId} */
  getChecklistById(checklistId: string): Observable<OffboardingChecklist> {
    return this.http.get<OffboardingChecklist>(`${this.apiUrl}/${checklistId}`);
  }

  /** PUT /offboarding/checklists/{checklistId}/items/{itemId} */
  updateChecklistItem(
    checklistId: string,
    itemId: string,
    body: OffboardingChecklistItemRequest,
  ): Observable<OffboardingChecklistItem> {
    return this.http.put<OffboardingChecklistItem>(
      `${this.apiUrl}/${checklistId}/items/${itemId}`,
      body,
    );
  }
}
