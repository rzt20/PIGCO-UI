import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import type {
  Notification,
  NotificationId,
} from '@features/notifications/models/notification.model';
import { ApiNotificationBellSource } from './api-notification-bell.source';

/** Lo que necesita la campana del encabezado: las últimas notificaciones y cuántas faltan por leer. */
export interface NotificationBellSnapshot {
  /** Ordenadas de la más reciente a la más antigua. */
  recent: Notification[];
  unreadCount: number;
  /** IDs no leídos conocidos. Permite reflejar localmente el resultado del marcado masivo. */
  unreadIds: NotificationId[];
}

/**
 * Origen de datos de la campana del encabezado. La campana solo depende de este
 * contrato; la implementación activa consulta las notificaciones del usuario
 * autenticado con `GET /notifications` (el token lo agrega `authInterceptor`).
 */
@Injectable({
  providedIn: 'root',
  useFactory: () => inject(ApiNotificationBellSource),
})
export abstract class NotificationBellSource {
  abstract load(limit: number): Observable<NotificationBellSnapshot>;
  abstract markAsRead(id: NotificationId): Observable<void>;
  abstract markAllAsRead(): Observable<void>;
}
