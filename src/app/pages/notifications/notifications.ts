import type { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  type ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import type {
  Notification,
  NotificationId,
  NotificationPageMetadata,
  NotificationType,
} from '@features/notifications/models/notification.model';
import {
  notificationMessage,
  notificationTitle,
  NOTIFICATION_REFERENCE_LABELS,
  NOTIFICATION_REFERENCE_ROUTES,
  NOTIFICATION_TYPE_ICONS,
  NOTIFICATION_TYPE_LABELS,
} from '@features/notifications/notification.utils';
import { onRealtimeChange } from '@core/realtime/realtime.service';
import { NotificationBell } from '@features/notifications/services/notification-bell.service';
import { NotificationsService } from '@features/notifications/services/notifications.service';
import { EmptyState } from '@shared/components/empty-state/empty-state';
import { LoadingState } from '@shared/components/loading-state/loading-state';
import { PageHeader } from '@shared/components/page-header/page-header';
import { StatCard } from '@shared/components/stat-card/stat-card';
import { getHttpErrorMessage } from '@shared/http-errors';
import { LOCALE } from '@shared/utils';

const PAGE_SIZE = 10;

@Component({
  selector: 'app-notifications',
  imports: [EmptyState, LoadingState, PageHeader, RouterLink, StatCard],
  templateUrl: './notifications.html',
  styleUrl: './notifications.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'onEscape()',
  },
})
export class Notifications {
  private readonly notificationsService = inject(NotificationsService);
  private readonly notificationBell = inject(NotificationBell);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);

  private readonly detailClose = viewChild<ElementRef<HTMLButtonElement>>('detailClose');
  private previousFocus: HTMLElement | null = null;

  protected readonly notifications = signal<Notification[]>([]);
  protected readonly pageInfo = signal<NotificationPageMetadata | null>(null);
  protected readonly currentPage = signal(0);

  protected readonly isLoading = signal(false);
  protected readonly markingId = signal<string | null>(null);
  protected readonly isMarkingAll = signal(false);

  protected readonly loadError = signal('');
  protected readonly actionError = signal('');
  protected readonly successMessage = signal('');

  protected readonly selectedNotification = signal<Notification | null>(null);
  protected readonly detailError = signal('');

  protected readonly totalElements = computed(() => this.pageInfo()?.totalElements ?? 0);
  protected readonly totalPages = computed(() => this.pageInfo()?.totalPages ?? 0);
  protected readonly currentPageNumber = computed(() => this.currentPage() + 1);
  protected readonly isFirstPage = computed(() => this.currentPage() === 0);
  protected readonly isLastPage = computed(() => this.currentPage() + 1 >= this.totalPages());
  protected readonly hasPagination = computed(() => this.totalPages() > 1);
  protected readonly hasNotifications = computed(() => this.notifications().length > 0);
  protected readonly isMarking = computed(() => this.markingId() !== null);

  /** Las acciones solo afectan a la página visible; el backend marcado masivo sí es global. */
  protected readonly unreadCount = computed(
    () => this.notifications().filter((notification) => !notification.read).length,
  );
  protected readonly hasUnreadOnPage = computed(() => this.unreadCount() > 0);
  protected readonly readCount = computed(
    () => this.notifications().filter((notification) => notification.read).length,
  );
  protected readonly isMarkAllDisabled = computed(
    () => this.isMarking() || this.isMarkingAll() || this.isLoading(),
  );

  protected readonly showPagination = computed(
    () => !this.isLoading() && !this.loadError() && this.hasPagination(),
  );

  constructor() {
    this.loadNotifications();

    // La campana del encabezado ya se refresca por su cuenta con el mismo aviso.
    onRealtimeChange('notifications', () => this.loadNotifications());
  }

  // ---------- Consulta ----------

  protected loadNotifications(): void {
    if (this.isLoading()) {
      return;
    }

    this.isLoading.set(true);
    this.loadError.set('');
    this.actionError.set('');
    this.successMessage.set('');

    this.notificationsService
      .getNotifications({ page: this.currentPage(), size: PAGE_SIZE })
      .subscribe({
        next: (response) => {
          this.notifications.set(response.content);
          this.pageInfo.set(response.page);
          this.isLoading.set(false);
        },
        error: (error: HttpErrorResponse) => {
          this.loadError.set(
            this.getErrorMessage(error, 'No se pudieron cargar las notificaciones.'),
          );
          this.isLoading.set(false);
        },
      });
  }

  // ---------- Presentación ----------

  protected clearSuccessMessage(): void {
    this.successMessage.set('');
  }

  protected clearActionError(): void {
    this.actionError.set('');
  }

  protected isHrRequest(type: NotificationType): boolean {
    return type === 'HR_REQUEST';
  }

  protected isEvent(type: NotificationType): boolean {
    return type === 'EVENT';
  }

  protected getTypeLabel(type: NotificationType): string {
    return NOTIFICATION_TYPE_LABELS[type] ?? type;
  }

  protected getTitle(notification: Notification): string {
    return notificationTitle(notification);
  }

  protected getReferenceRoute(type: NotificationType): string {
    return NOTIFICATION_REFERENCE_ROUTES[type];
  }

  protected getReferenceLabel(type: NotificationType): string {
    return NOTIFICATION_REFERENCE_LABELS[type];
  }

  protected getTypeIcon(type: NotificationType): string {
    return NOTIFICATION_TYPE_ICONS[type] ?? 'bi-bell';
  }

  protected getMessage(notification: Notification): string {
    return notificationMessage(notification);
  }

  protected formatDateTime(value: string): string {
    return new Intl.DateTimeFormat(LOCALE, {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(value));
  }

  protected isMarkingNotification(notification: Notification): boolean {
    return this.markingId() === notification.id;
  }

  // ---------- Detalle (modal) ----------

  protected openDetail(notification: Notification): void {
    if (this.isMarking()) {
      return;
    }

    this.previousFocus = this.document.activeElement as HTMLElement | null;
    this.detailError.set('');
    this.selectedNotification.set(notification);

    afterNextRender(() => this.detailClose()?.nativeElement.focus(), { injector: this.injector });
  }

  protected closeDetail(): void {
    if (this.isMarking()) {
      return;
    }

    this.selectedNotification.set(null);
    this.detailError.set('');
    this.restoreFocus();
  }

  protected onEscape(): void {
    if (this.selectedNotification()) {
      this.closeDetail();
    }
  }

  protected onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeDetail();
    }
  }

  /** Navegar al recurso equivale a abrirlo desde la campana: se marca como leída. */
  protected openReference(notification: Notification): void {
    if (!notification.read) {
      this.markAsRead(notification, true);
    }

    this.selectedNotification.set(null);
    this.detailError.set('');
    this.restoreFocus();
  }

  private restoreFocus(): void {
    this.previousFocus?.focus();
    this.previousFocus = null;
  }

  // ---------- Acciones ----------

  protected markAsRead(notification: Notification, fromDetail = false): void {
    if (notification.read || this.isMarking() || this.isMarkingAll() || this.isLoading()) {
      return;
    }

    this.markingId.set(notification.id);
    this.actionError.set('');
    this.detailError.set('');
    this.successMessage.set('');

    this.notificationsService
      .markAsRead(notification.id)
      .pipe(finalize(() => this.markingId.set(null)))
      .subscribe({
        next: () => {
          this.markReadLocally([notification.id]);
          this.notificationBell.refresh();

          if (!fromDetail) {
            this.successMessage.set('La notificación se marcó como leída correctamente.');
          }
        },
        error: (error: HttpErrorResponse) => {
          this.reportMarkError(error, 'No se pudo marcar la notificación como leída.', fromDetail);
        },
      });
  }

  /** Usa el endpoint masivo del backend y sincroniza lista, resumen y campana. */
  protected markAllAsRead(): void {
    if (this.isMarking() || this.isMarkingAll() || this.isLoading() || this.unreadCount() === 0) {
      return;
    }

    this.isMarkingAll.set(true);
    this.actionError.set('');
    this.successMessage.set('');

    this.notificationsService
      .markAllAsRead()
      .pipe(finalize(() => this.isMarkingAll.set(false)))
      .subscribe({
        next: () => {
          this.markReadLocally(this.notifications().map((item) => item.id));
          this.notificationBell.refresh();
          this.successMessage.set('Todas tus notificaciones se marcaron como leídas.');
        },
        error: (error: HttpErrorResponse) => {
          this.reportMarkError(error, 'No se pudieron marcar todas como leídas.');
        },
      });
  }

  // ---------- Paginación ----------

  protected previousPage(): void {
    this.goToPage(this.currentPage() - 1);
  }

  protected nextPage(): void {
    this.goToPage(this.currentPage() + 1);
  }

  private goToPage(page: number): void {
    if (this.isLoading() || page < 0 || page >= this.totalPages()) {
      return;
    }

    this.currentPage.set(page);
    this.loadNotifications();
  }

  // ---------- Errores ----------

  /** Refleja el marcado en la lista y en el modal abierto, sin recargar la página. */
  private markReadLocally(ids: readonly NotificationId[]): void {
    this.notifications.update((items) =>
      items.map((item) => (ids.includes(item.id) ? { ...item, read: true } : item)),
    );
    this.selectedNotification.update((selected) =>
      selected && ids.includes(selected.id) ? { ...selected, read: true } : selected,
    );
  }

  private reportMarkError(error: HttpErrorResponse, fallback: string, fromDetail = false): void {
    const message = this.getErrorMessage(error, fallback);
    if (fromDetail) {
      this.detailError.set(message);
    } else {
      this.actionError.set(message);
    }
  }

  private getErrorMessage(error: HttpErrorResponse, fallback: string): string {
    return getHttpErrorMessage(error, fallback, {
      403: 'No tienes permiso para realizar esta operación.',
      404: 'La notificación ya no existe o no se encontró.',
    });
  }
}
