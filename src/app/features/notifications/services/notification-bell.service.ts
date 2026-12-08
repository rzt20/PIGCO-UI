import { computed, inject, Injectable, signal } from '@angular/core';
import { finalize } from 'rxjs';

import type {
  Notification,
  NotificationId,
} from '@features/notifications/models/notification.model';
import { NotificationBellSource } from './notification-bell.source';

/** Notificaciones que caben en el panel desplegable de la campana. */
const BELL_LIMIT = 5;

/**
 * Estado compartido de la campana del encabezado. Cualquier pantalla puede llamar
 * a `refresh()` después de un cambio (p. ej. al marcar como leída en Notificaciones)
 * para que el contador se mantenga al día.
 */
@Injectable({ providedIn: 'root' })
export class NotificationBell {
  private readonly source = inject(NotificationBellSource);
  private readonly pendingIds = signal<readonly NotificationId[]>([]);

  readonly recent = signal<Notification[]>([]);
  readonly unreadCount = signal(0);
  readonly unreadIds = signal<NotificationId[]>([]);
  readonly isLoading = signal(false);
  readonly loadError = signal(false);
  readonly isMarkingAll = signal(false);
  readonly markAllError = signal(false);
  /** Notificaciones cuyo marcado individual falló y se pueden reintentar. */
  readonly markErrors = signal<readonly NotificationId[]>([]);

  readonly hasUnread = computed(() => this.unreadCount() > 0);

  /** Texto de la insignia: a partir de 10 se abrevia para no deformar el icono. */
  readonly badgeLabel = computed(() => (this.unreadCount() > 9 ? '9+' : `${this.unreadCount()}`));

  refresh(): void {
    if (this.isMarkingAll()) {
      return;
    }

    this.isLoading.set(true);
    this.loadError.set(false);
    this.markErrors.set([]);

    this.source.load(BELL_LIMIT).subscribe({
      next: ({ recent, unreadCount, unreadIds }) => {
        this.recent.set(recent);
        this.unreadCount.set(unreadCount);
        this.unreadIds.set(unreadIds);
        this.isLoading.set(false);
      },
      error: () => {
        this.loadError.set(true);
        this.isLoading.set(false);
      },
    });
  }

  /** Marca como leída de inmediato (optimista) y revierte si el servidor falla. */
  markAsRead(notification: Notification): void {
    if (notification.read || this.isMarkingAll() || this.pendingIds().includes(notification.id)) {
      return;
    }

    this.pendingIds.update((ids) => [...ids, notification.id]);
    this.clearMarkError(notification.id);
    this.setRead(notification.id, true);

    this.source.markAsRead(notification.id).subscribe({
      next: () => this.finishPending(notification.id),
      error: () => {
        this.finishPending(notification.id);
        this.setRead(notification.id, false);
        this.addMarkError(notification.id);
      },
    });
  }

  /** Error visible en la campana para una notificación concreta. */
  hasMarkError(id: NotificationId): boolean {
    return this.markErrors().includes(id);
  }

  /**
   * Marca todas las no leídas con `PUT /notifications/read-all`. El estado cambia
   * solo cuando el backend responde correctamente; si falla, se permite reintentar.
   */
  markAllAsRead(): void {
    const ids = this.unreadIds();

    if (this.isMarkingAll() || ids.length === 0 || this.pendingIds().length > 0) {
      return;
    }

    this.isMarkingAll.set(true);
    this.markAllError.set(false);

    this.source
      .markAllAsRead()
      .pipe(finalize(() => this.isMarkingAll.set(false)))
      .subscribe({
        next: () => {
          ids.forEach((id) => this.setRead(id, true));
          this.markErrors.set([]);
        },
        error: () => this.markAllError.set(true),
      });
  }

  private finishPending(id: NotificationId): void {
    this.pendingIds.update((ids) => ids.filter((pendingId) => pendingId !== id));
  }

  private clearMarkError(id: NotificationId): void {
    this.markErrors.update((ids) => ids.filter((markErrorId) => markErrorId !== id));
  }

  private addMarkError(id: NotificationId): void {
    this.markErrors.update((ids) => (ids.includes(id) ? ids : [...ids, id]));
  }

  private setRead(id: NotificationId, read: boolean): void {
    this.recent.update((items) => items.map((item) => (item.id === id ? { ...item, read } : item)));
    this.unreadCount.update((count) => Math.max(count + (read ? -1 : 1), 0));
    this.unreadIds.update((ids) => {
      if (read) {
        return ids.filter((current) => current !== id);
      }

      return ids.includes(id) ? ids : [id, ...ids];
    });
  }
}
