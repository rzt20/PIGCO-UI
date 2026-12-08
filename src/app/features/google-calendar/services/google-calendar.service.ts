import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@env/environment';
import type {
  GoogleCalendarAuthorizationUrl,
  GoogleCalendarEventsResponse,
  GoogleCalendarStatus,
} from '@features/google-calendar/models/google-calendar.model';
import type { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class GoogleCalendarService {
  private readonly http = inject(HttpClient);

  private readonly apiUrl = `${environment.apiUrl.replace(/\/$/, '')}/google-calendar`;

  /** GET /google-calendar/status */
  getStatus(): Observable<GoogleCalendarStatus> {
    return this.http.get<GoogleCalendarStatus>(`${this.apiUrl}/status`);
  }

  /** POST /google-calendar/connect */
  getAuthorizationUrl(): Observable<GoogleCalendarAuthorizationUrl> {
    return this.http.post<GoogleCalendarAuthorizationUrl>(`${this.apiUrl}/connect`, {});
  }

  /** GET /google-calendar/events — solo lectura; los tokens nunca llegan al navegador. */
  getEvents(startDate: string, endDate: string): Observable<GoogleCalendarEventsResponse> {
    return this.http.get<GoogleCalendarEventsResponse>(`${this.apiUrl}/events`, {
      params: { startDate, endDate },
    });
  }

  /** DELETE /google-calendar/disconnect */
  disconnect(): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/disconnect`);
  }

  /** Aísla la navegación completa para poder comprobarla en las pruebas. */
  redirectToGoogle(url: string): void {
    this.assignLocation(url);
  }

  protected assignLocation(url: string): void {
    window.location.assign(url);
  }
}
