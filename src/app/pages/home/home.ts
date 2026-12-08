import { formatDate } from '@angular/common';
import type { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { onRealtimeChange } from '@core/realtime/realtime.service';
import type { DashboardData } from '@features/dashboard/models/dashboard.model';
import { DashboardService } from '@features/dashboard/services/dashboard.service';
import type { PigcoEvent } from '@features/events/models/event.model';
import {
  HR_REQUEST_TYPE_LABELS,
  type HrRequest,
} from '@features/hr-requests/models/hr-request.model';
import { HrRequestsService } from '@features/hr-requests/services/hr-requests.service';
import { formatRelativeTime } from '@features/notifications/notification.utils';
import { EmployeeProfile } from '@shared/components/employee-profile/employee-profile';
import { EmptyState } from '@shared/components/empty-state/empty-state';
import { PageHeader } from '@shared/components/page-header/page-header';
import { StatCard } from '@shared/components/stat-card/stat-card';
import { getHttpErrorMessage } from '@shared/http-errors';
import { Clock } from '@shared/clock';
import { formatDateRange, LOCALE, pluralize, TIME_FORMAT } from '@shared/utils';

const WEEKDAY_FORMAT = new Intl.DateTimeFormat(LOCALE, { weekday: 'long' });
const DAY_MONTH_FORMAT = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long' });

@Component({
  selector: 'app-home',
  imports: [RouterLink, PageHeader, StatCard, EmployeeProfile, EmptyState],
  templateUrl: './home.html',
  styleUrl: './home.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(AuthService);
  private readonly dashboardService = inject(DashboardService);
  private readonly hrRequestsService = inject(HrRequestsService);
  private readonly clock = inject(Clock);

  readonly currentUser = this.authService.getCurrentUser();

  readonly dashboardData = signal<DashboardData | null>(null);
  readonly isLoading = signal(true);
  readonly loadError = signal('');

  protected readonly canDecideRequests = this.hrRequestsService.canDecide();

  protected readonly pendingRequestsTotal = computed(
    () => this.dashboardData()?.pendingRequestsTotal ?? 0,
  );

  protected readonly showPendingRequestsLink = computed(
    () => this.canDecideRequests && this.pendingRequestsTotal() > 0,
  );

  protected readonly pendingRequestsLinkLabel = computed(
    () => `Ver las ${pluralize(this.pendingRequestsTotal(), 'solicitud', 'solicitudes')}`,
  );

  /** Alias para usar el formateador de tiempo relativo directamente en la plantilla. */
  protected readonly relativeTime = formatRelativeTime;

  /** Placeholders del esqueleto de carga; su cantidad es solo aproximada. */
  protected readonly skeletonStatCards = [0, 1, 2, 3, 4];
  protected readonly skeletonRows = [0, 1, 2];
  protected readonly skeletonSmallRows = [0, 1];

  constructor() {
    this.loadDashboard();

    onRealtimeChange('dashboard', () => this.loadDashboard());
  }

  get welcomeName(): string {
    const fullName = this.currentUser?.fullName?.trim();

    return fullName ? fullName.split(/\s+/).slice(0, 2).join(' ') : '';
  }

  get welcomeTitle(): string {
    return `¡Bienvenido, ${this.welcomeName}!`;
  }

  /** "Martes, 24 de noviembre · Tienes 7 solicitudes por revisar y 4 eventos esta semana (2 hoy)." */
  protected readonly welcomeSubtitle = computed(() => {
    const data = this.dashboardData();
    const today = this.clock.now();
    const dateLabel = `${capitalize(WEEKDAY_FORMAT.format(today))}, ${DAY_MONTH_FORMAT.format(today)}`;

    if (!data) {
      return dateLabel;
    }

    const parts = [pendingRequestsClause(data), eventsClause(data)].filter(Boolean);

    return parts.length ? `${dateLabel} · Tienes ${parts.join(' y ')}.` : dateLabel;
  });

  protected loadDashboard(): void {
    this.isLoading.set(true);
    this.loadError.set('');

    this.dashboardService
      .getDashboardData()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.dashboardData.set(data);
          this.isLoading.set(false);
        },
        error: (error: HttpErrorResponse) => {
          this.isLoading.set(false);
          this.loadError.set(this.getErrorMessage(error));
        },
      });
  }

  // ---------- Requiere tu atención ----------

  protected getRequestPeriodLabel(request: HrRequest): string {
    const typeLabel = HR_REQUEST_TYPE_LABELS[request.type];
    const range = formatDateRange(request.startDate, request.endDate);
    const days = countDaysInclusive(request.startDate, request.endDate);
    const daysLabel = days > 0 ? pluralize(days, 'día', 'días') : '';

    return [typeLabel, range, daysLabel].filter(Boolean).join(' · ');
  }

  // ---------- Próximos eventos ----------

  protected getEventDayBadge(event: PigcoEvent): { month: string; day: number } {
    const start = new Date(event.startDate);

    return {
      month: new Intl.DateTimeFormat(LOCALE, { month: 'short' })
        .format(start)
        .replace('.', '')
        .toUpperCase(),
      day: start.getDate(),
    };
  }

  /** "26 de noviembre": fecha completa del evento para lectores de pantalla. */
  protected getEventFullDateLabel(event: PigcoEvent): string {
    return capitalize(DAY_MONTH_FORMAT.format(new Date(event.startDate)));
  }

  protected getEventTimeLabel(event: PigcoEvent): string {
    const start = formatDate(event.startDate, TIME_FORMAT, LOCALE);
    const end = formatDate(event.endDate, TIME_FORMAT, LOCALE);

    return `${start} – ${end}`;
  }

  private getErrorMessage(error: HttpErrorResponse): string {
    return getHttpErrorMessage(
      error,
      'No se pudo cargar el resumen general. Intenta nuevamente más tarde.',
    );
  }
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function pendingRequestsClause(data: DashboardData): string {
  if (data.pendingRequestsTotal === 0) {
    return '';
  }

  return `${pluralize(data.pendingRequestsTotal, 'solicitud', 'solicitudes')} por revisar`;
}

function eventsClause(data: DashboardData): string {
  if (data.upcomingEventsThisWeekCount === 0) {
    return '';
  }

  const eventsLabel = `${pluralize(data.upcomingEventsThisWeekCount, 'evento', 'eventos')} esta semana`;
  const todayLabel = data.todayEventsCount > 0 ? ` (${data.todayEventsCount} hoy)` : '';

  return `${eventsLabel}${todayLabel}`;
}

/** Días entre dos fechas `yyyy-MM-dd`, inclusivo (mismo día cuenta como 1). */
function countDaysInclusive(startDate: string, endDate: string): number {
  if (!startDate || !endDate) {
    return 0;
  }

  const start = Date.parse(startDate);
  const end = Date.parse(endDate);

  if (Number.isNaN(start) || Number.isNaN(end) || end < start) {
    return 0;
  }

  const msPerDay = 24 * 60 * 60 * 1000;

  return Math.round((end - start) / msPerDay) + 1;
}
