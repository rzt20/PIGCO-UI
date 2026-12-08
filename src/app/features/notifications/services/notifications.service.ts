import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';

import { environment } from '@env/environment';
import type {
  NotificationFilters,
  NotificationId,
  NotificationPage,
} from '@features/notifications/models/notification.model';
import { sortByNewest } from '@shared/utils';

@Injectable({
  providedIn: 'root',
})
export class NotificationsService {
  private readonly http = inject(HttpClient);

  private readonly apiUrl = `${environment.apiUrl.replace(/\/$/, '')}/notifications`;

  /**
   * GET /notifications — consulta las notificaciones del usuario autenticado,
   * de la más reciente a la más antigua (el backend ya pagina en ese orden; aquí se
   * garantiza también dentro de la página).
   */
  getNotifications(filters: NotificationFilters = {}): Observable<NotificationPage> {
    let params = new HttpParams();

    if (filters.page !== undefined) {
      params = params.set('page', filters.page);
    }

    if (filters.size !== undefined) {
      params = params.set('size', filters.size);
    }

    return this.http
      .get<NotificationPage>(this.apiUrl, { params })
      .pipe(map((page) => ({ ...page, content: sortByNewest(page.content) })));
  }

  /** PUT /notifications/{notificationId}/read — marca una notificación como leída. */
  markAsRead(notificationId: NotificationId): Observable<void> {
    return this.http.put<void>(`${this.apiUrl}/${notificationId}/read`, null);
  }

  /** PUT /notifications/read-all — marca todas las no leídas del usuario como leídas. */
  markAllAsRead(): Observable<void> {
    return this.http.put<void>(`${this.apiUrl}/read-all`, null);
  }
}
