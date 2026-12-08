import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';

import type { NotificationId } from '@features/notifications/models/notification.model';
import type { NotificationBellSnapshot, NotificationBellSource } from './notification-bell.source';
import { NotificationsService } from './notifications.service';

/**
 * Cuántas notificaciones se revisan para calcular las no leídas mientras el backend
 * no exponga un conteo propio.
 */
const UNREAD_SAMPLE_SIZE = 50;

/**
 * Campana con las notificaciones reales del usuario autenticado (el token lo agrega
 * `authInterceptor`).
 */
@Injectable({ providedIn: 'root' })
export class ApiNotificationBellSource implements NotificationBellSource {
  private readonly notificationsService = inject(NotificationsService);

  load(limit: number): Observable<NotificationBellSnapshot> {
    return this.notificationsService
      .getNotifications({ page: 0, size: Math.max(limit, UNREAD_SAMPLE_SIZE) })
      .pipe(
        map(({ content }) => {
          const unread = content.filter((notification) => !notification.read);

          return {
            recent: content.slice(0, limit),
            unreadCount: unread.length,
            unreadIds: unread.map((notification) => notification.id),
          };
        }),
      );
  }

  markAsRead(id: NotificationId): Observable<void> {
    return this.notificationsService.markAsRead(id);
  }

  markAllAsRead(): Observable<void> {
    return this.notificationsService.markAllAsRead();
  }
}
