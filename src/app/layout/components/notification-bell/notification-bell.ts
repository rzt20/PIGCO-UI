import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import type { Notification } from '@features/notifications/models/notification.model';
import {
  formatRelativeTime,
  notificationMessage,
  notificationOpenLabel,
  notificationTitle,
  NOTIFICATION_REFERENCE_ROUTES,
  NOTIFICATION_TYPE_ICONS,
} from '@features/notifications/notification.utils';
import { NotificationBell as NotificationBellState } from '@features/notifications/services/notification-bell.service';
import { onRealtimeChange } from '@core/realtime/realtime.service';

/**
 * Campana del encabezado: contador de no leídas y las últimas notificaciones
 * (más recientes primero). Al abrir una notificación se marca como leída y se
 * navega al módulo relacionado.
 */
@Component({
  selector: 'app-notification-bell',
  imports: [RouterLink],
  templateUrl: './notification-bell.html',
  styleUrl: './notification-bell.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'close(true)',
  },
})
export class NotificationBell {
  private readonly router = inject(Router);
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly toggleButton = viewChild<ElementRef<HTMLButtonElement>>('toggleButton');

  protected readonly bell = inject(NotificationBellState);
  protected readonly open = signal(false);

  protected readonly buttonLabel = computed(() => {
    const count = this.bell.unreadCount();

    if (count === 0) {
      return 'Notificaciones, sin pendientes';
    }

    return count === 1 ? 'Notificaciones, 1 sin leer' : `Notificaciones, ${count} sin leer`;
  });

  protected readonly unreadSummary = computed(() => {
    const count = this.bell.unreadCount();

    if (count === 0) {
      return 'Estás al día';
    }

    return count === 1 ? '1 sin leer' : `${count} sin leer`;
  });

  protected readonly showLoading = computed(
    () => this.bell.isLoading() && this.bell.recent().length === 0,
  );

  protected readonly markAllLabel = computed(() =>
    this.bell.isMarkingAll() ? 'Marcando...' : 'Marcar todas como leídas',
  );

  protected readonly showMarkAllError = computed(
    () => this.bell.markAllError() && !this.bell.isLoading(),
  );

  constructor() {
    this.bell.refresh();

    // Las novedades llegan por STOMP; no hace falta sondear cada cierto tiempo.
    onRealtimeChange('notifications', () => this.bell.refresh());
  }

  protected toggle(): void {
    if (this.open()) {
      this.close();
      return;
    }

    // Al abrir se consulta de nuevo para mostrar lo que haya llegado mientras tanto.
    this.bell.refresh();
    this.open.set(true);
  }

  protected close(restoreFocus = false): void {
    if (!this.open()) {
      return;
    }

    this.open.set(false);

    if (restoreFocus) {
      this.toggleButton()?.nativeElement.focus();
    }
  }

  protected onDocumentClick(event: MouseEvent): void {
    if (!this.elementRef.nativeElement.contains(event.target as Node)) {
      this.close();
    }
  }

  protected openNotification(notification: Notification): void {
    this.bell.markAsRead(notification);
    this.close();
    this.router.navigateByUrl(NOTIFICATION_REFERENCE_ROUTES[notification.type]);
  }

  /** Marca una notificación sin navegar ni cerrar el panel. */
  protected markOneAsRead(notification: Notification): void {
    this.bell.markAsRead(notification);
  }

  protected markOneLabel(notification: Notification): string {
    return `Marcar "${notification.title}" como leída`;
  }

  protected getIcon(notification: Notification): string {
    return NOTIFICATION_TYPE_ICONS[notification.type] ?? 'bi-bell';
  }

  protected getChipClass(notification: Notification): string {
    return notification.type === 'EVENT' ? 'icon-chip-info' : 'icon-chip-primary';
  }

  protected getTitle(notification: Notification): string {
    return notificationTitle(notification);
  }

  protected getMessage(notification: Notification): string {
    return notificationMessage(notification);
  }

  protected openLabel(notification: Notification): string {
    return notificationOpenLabel(notification);
  }

  protected getRelativeTime(notification: Notification): string {
    return formatRelativeTime(notification.createdAt);
  }
}
