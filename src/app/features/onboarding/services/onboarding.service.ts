import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import { environment } from '@env/environment';
import type {
  Checklist,
  ChecklistItem,
  ChecklistItemCreateRequest,
  ChecklistItemRequest,
  ChecklistPage,
  ChecklistRequest,
} from '@features/onboarding/models/onboarding.model';

/**
 * Cliente HTTP del módulo de Onboarding.
 *
 * Contrato: `open-api/open-api.yaml` → `/onboarding/checklists`.
 */
@Injectable({
  providedIn: 'root',
})
export class OnboardingService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/onboarding/checklists`;

  /** GET /onboarding/checklists */
  getChecklists(page = 0, size = 100): Observable<ChecklistPage> {
    return this.http.get<ChecklistPage>(this.apiUrl, {
      params: {
        page,
        size,
      },
    });
  }

  /** GET /onboarding/checklists/{checklistId} */
  getChecklistById(checklistId: string): Observable<Checklist> {
    return this.http.get<Checklist>(`${this.apiUrl}/${checklistId}`);
  }

  /** POST /onboarding/checklists */
  createChecklist(body: ChecklistRequest): Observable<Checklist> {
    return this.http.post<Checklist>(this.apiUrl, body);
  }

  /** POST /onboarding/checklists/{checklistId}/items */
  createChecklistItem(
    checklistId: string,
    body: ChecklistItemCreateRequest,
  ): Observable<ChecklistItem> {
    return this.http.post<ChecklistItem>(`${this.apiUrl}/${checklistId}/items`, body);
  }

  /** PUT /onboarding/checklists/{checklistId}/items/{itemId} */
  updateChecklistItem(
    checklistId: string,
    itemId: string,
    body: ChecklistItemRequest,
  ): Observable<ChecklistItem> {
    return this.http.put<ChecklistItem>(`${this.apiUrl}/${checklistId}/items/${itemId}`, body);
  }
}
