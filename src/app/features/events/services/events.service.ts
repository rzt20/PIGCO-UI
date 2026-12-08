import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import { environment } from '@env/environment';
import { AuthService } from '@core/auth/auth.service';
import type {
  EventFilters,
  EventPage,
  EventRequest,
  PigcoEvent,
} from '@features/events/models/event.model';

@Injectable({
  providedIn: 'root',
})
export class EventsService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  private readonly apiUrl = `${environment.apiUrl.replace(/\/$/, '')}/events`;

  /**
   * Regla de interfaz (el backend responde 403 a COLLABORATOR en POST/PUT/DELETE):
   * Capital Humano (CCHH) crea, edita y cancela eventos.
   */
  canManageEvents(): boolean {
    const role = this.authService.getCurrentUser()?.role;

    return role === 'HUMAN_CAPITAL';
  }

  /** GET /events */
  getEvents(filters: EventFilters = {}): Observable<EventPage> {
    let params = new HttpParams();

    if (filters.page !== undefined) {
      params = params.set('page', filters.page);
    }

    if (filters.size !== undefined) {
      params = params.set('size', filters.size);
    }

    if (filters.startDate) {
      params = params.set('startDate', filters.startDate);
    }

    if (filters.endDate) {
      params = params.set('endDate', filters.endDate);
    }

    return this.http.get<EventPage>(this.apiUrl, { params });
  }

  /** GET /events/{eventId} */
  getEventById(eventId: string): Observable<PigcoEvent> {
    return this.http.get<PigcoEvent>(`${this.apiUrl}/${eventId}`);
  }

  /** POST /events */
  createEvent(body: EventRequest): Observable<PigcoEvent> {
    return this.http.post<PigcoEvent>(this.apiUrl, body);
  }

  /** PUT /events/{eventId} */
  updateEvent(eventId: string, body: EventRequest): Observable<PigcoEvent> {
    return this.http.put<PigcoEvent>(`${this.apiUrl}/${eventId}`, body);
  }

  /** DELETE /events/{eventId} */
  cancelEvent(eventId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${eventId}`);
  }
}
