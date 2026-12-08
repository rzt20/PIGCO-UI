import { Injectable } from '@angular/core';
import { of, type Observable } from 'rxjs';

import type {
  Notification,
  NotificationId,
} from '@features/notifications/models/notification.model';
import { sortByNewest } from '@shared/utils';
import type { NotificationBellSnapshot, NotificationBellSource } from './notification-bell.source';

const MINUTE = 60_000;

/** Fecha relativa a "ahora" para que los datos de prueba siempre parezcan recientes. */
function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * MINUTE).toISOString();
}

/**
 * Datos de prueba de la campana (en memoria). Marcar como leída persiste mientras
 * la sesión del navegador siga abierta. Se reemplaza por `ApiNotificationBellSource`.
 */
@Injectable({ providedIn: 'root' })
export class MockNotificationBellSource implements NotificationBellSource {
  private notifications: Notification[] = [
    {
      id: 'mock-0001',
      title: 'Solicitud de vacaciones aprobada',
      message: 'Capital Humano (CCHH) aprobó tu solicitud de vacaciones del 22 al 26 de diciembre.',
      type: 'HR_REQUEST',
      read: false,
      createdAt: minutesAgo(4),
      referenceId: null,
    },
    {
      id: 'mock-0002',
      title: 'Nuevo evento: Posada navideña',
      message: 'Fuiste invitado al evento "Posada navideña" el viernes 19 de diciembre.',
      type: 'EVENT',
      read: false,
      createdAt: minutesAgo(52),
      referenceId: null,
    },
    {
      id: 'mock-0003',
      title: 'Solicitud de permiso recibida',
      message: 'Tu solicitud de permiso personal fue registrada y está pendiente de revisión.',
      type: 'HR_REQUEST',
      read: false,
      createdAt: minutesAgo(60 * 5),
      referenceId: null,
    },
    {
      id: 'mock-0004',
      title: 'Capacitación de seguridad',
      message: 'Recuerda la capacitación en seguridad de la información de mañana a las 10:00.',
      type: 'EVENT',
      read: true,
      createdAt: minutesAgo(60 * 26),
      referenceId: null,
    },
    {
      id: 'mock-0005',
      title: 'Solicitud de vacaciones rechazada',
      message:
        'Tu solicitud de vacaciones de octubre fue rechazada. Revisa el comentario de Capital Humano (CCHH).',
      type: 'HR_REQUEST',
      read: true,
      createdAt: minutesAgo(60 * 24 * 3),
      referenceId: null,
    },
  ];

  load(limit: number): Observable<NotificationBellSnapshot> {
    const ordered = sortByNewest(this.notifications);
    const unread = ordered.filter((notification) => !notification.read);

    return of({
      recent: ordered.slice(0, limit),
      unreadCount: unread.length,
      unreadIds: unread.map((notification) => notification.id),
    });
  }

  markAsRead(id: NotificationId): Observable<void> {
    this.notifications = this.notifications.map((notification) =>
      notification.id === id ? { ...notification, read: true } : notification,
    );

    return of(undefined);
  }

  markAllAsRead(): Observable<void> {
    this.notifications = this.notifications.map((notification) => ({
      ...notification,
      read: true,
    }));

    return of(undefined);
  }
}
