import { formatDate, NgClass } from '@angular/common';
import type { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin, fromEvent } from 'rxjs';
import { filter } from 'rxjs/operators';
import {
  HR_REQUEST_STATUS_LABELS,
  HR_REQUEST_TYPE_LABELS,
  type HrRequest,
  type HrRequestPageMetadata,
  type HrRequestStatusType,
  type HrRequestType,
  type SortDirection,
} from '@features/hr-requests/models/hr-request.model';
import { HrRequestsService } from '@features/hr-requests/services/hr-requests.service';
import { onRealtimeChange } from '@core/realtime/realtime.service';
import { ROLE_LABELS } from '@features/employees/models/employee.model';
import { Clock } from '@shared/clock';
import { EmptyState } from '@shared/components/empty-state/empty-state';
import { LoadingState } from '@shared/components/loading-state/loading-state';
import { PageHeader } from '@shared/components/page-header/page-header';
import { StatCard } from '@shared/components/stat-card/stat-card';
import { getHttpErrorMessage } from '@shared/http-errors';
import { DATE_FORMAT, DATE_TIME_FORMAT, formatDateRange, getInitials, LOCALE } from '@shared/utils';
import { endNotBeforeStart, notBlank, notInPast, toIsoDate } from '@shared/validators';

interface Summary {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
}

@Component({
  selector: 'app-hr-requests',
  imports: [NgClass, EmptyState, LoadingState, PageHeader, ReactiveFormsModule, StatCard],
  templateUrl: './hr-requests.html',
  styleUrl: './hr-requests.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HrRequests {
  private readonly hrRequestsService = inject(HrRequestsService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly clock = inject(Clock);

  protected readonly typeOptions: HrRequestType[] = ['VACATION', 'PERMISSION'];

  protected readonly canCreate = this.hrRequestsService.canCreate();
  protected readonly canDecide = this.hrRequestsService.canDecide();

  protected readonly requests = signal<HrRequest[]>([]);
  protected readonly pageInfo = signal<HrRequestPageMetadata | null>(null);
  protected readonly summary = signal<Summary>({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
  });

  protected readonly statusFilter = signal<HrRequestStatusType | ''>('');
  protected readonly typeFilter = signal<HrRequestType | ''>('');
  protected readonly sortDirection = signal<SortDirection>('DESC');
  protected readonly hasActiveFilters = computed(
    () => !!this.statusFilter() || !!this.typeFilter() || this.sortDirection() !== 'DESC',
  );
  protected readonly currentPage = signal(0);

  protected readonly selectedRequest = signal<HrRequest | null>(null);
  protected readonly showForm = signal(false);

  protected readonly isLoading = signal(false);
  protected readonly isSaving = signal(false);
  protected readonly decisionAction = signal<'approve' | 'reject' | null>(null);
  protected readonly isRejecting = computed(() => this.decisionAction() === 'reject');
  protected readonly isApproving = computed(() => this.decisionAction() === 'approve');
  protected readonly loadError = signal('');
  protected readonly actionError = signal('');
  protected readonly successMessage = signal('');

  protected readonly requestForm = this.formBuilder.nonNullable.group(
    {
      type: ['VACATION' as HrRequestType, Validators.required],
      startDate: ['', [Validators.required, notInPast(() => this.todayIso())]],
      endDate: ['', Validators.required],
      description: ['', [Validators.required, notBlank]],
    },
    { validators: endNotBeforeStart },
  );

  /** Día mínimo seleccionable en el calendario: no se permiten fechas pasadas. */
  protected readonly minDate = signal(this.todayIso());

  private readonly startDateValue = toSignal(this.requestForm.controls.startDate.valueChanges, {
    initialValue: this.requestForm.controls.startDate.value,
  });

  /** El calendario de "Hasta" no deja elegir días anteriores a "Desde". */
  protected readonly minEndDate = computed(() => {
    const start = this.startDateValue();
    const today = this.minDate();

    return start && start > today ? start : today;
  });

  private readonly requestFormStatus = toSignal(this.requestForm.statusChanges, {
    initialValue: this.requestForm.status,
  });

  protected readonly isRequestSubmitDisabled = computed(
    () => this.isSaving() || this.requestFormStatus() !== 'VALID',
  );

  protected readonly decisionResponse = new FormControl('', { nonNullable: true });

  constructor() {
    this.loadRequests();
    this.loadSummary();

    onRealtimeChange('hr-requests', () => {
      this.loadRequests();
      this.loadSummary();
    });

    // Si la pantalla queda abierta durante un cambio de día, se actualiza el mínimo
    // del calendario al volver a la pestaña en vez de quedarse con el de la apertura.
    fromEvent(document, 'visibilitychange')
      .pipe(
        filter(() => document.visibilityState === 'visible'),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.refreshMinDate());
  }

  private todayIso(): string {
    return toIsoDate(this.clock.now());
  }

  private refreshMinDate(): void {
    this.minDate.set(this.todayIso());
    this.requestForm.controls.startDate.updateValueAndValidity();
  }

  // ---------- Etiquetas ----------

  protected getTypeLabel(type: HrRequestType): string {
    return HR_REQUEST_TYPE_LABELS[type] ?? type;
  }

  protected getStatusLabel(status: HrRequestStatusType): string {
    return HR_REQUEST_STATUS_LABELS[status] ?? status;
  }

  protected getRoleLabel(role: keyof typeof ROLE_LABELS): string {
    return ROLE_LABELS[role] ?? role;
  }

  protected getStatusClasses(status: HrRequestStatusType): string[] {
    const classes: Record<HrRequestStatusType, string[]> = {
      PENDING: ['bg-warning-subtle', 'text-warning-emphasis', 'border-warning-subtle'],
      APPROVED: ['bg-success-subtle', 'text-success-emphasis', 'border-success-subtle'],
      REJECTED: ['bg-danger-subtle', 'text-danger-emphasis', 'border-danger-subtle'],
    };

    return classes[status];
  }

  protected getTypeIcon(type: HrRequestType): string {
    return type === 'VACATION' ? 'bi-sun' : 'bi-clock-history';
  }

  protected getInitials(fullName: string): string {
    return getInitials(fullName);
  }

  /** Nombre del solicitante o, si no viene, el tipo de solicitud. */
  protected getRequesterName(request: HrRequest): string {
    return request.employee?.fullName || this.getTypeLabel(request.type);
  }

  protected getDetailAriaLabel(request: HrRequest): string {
    return `Ver detalle de la solicitud de ${this.getRequesterName(request)}`;
  }

  protected formatDate(value?: string): string {
    return value ? formatDate(value, DATE_TIME_FORMAT, LOCALE) : '';
  }

  /** Fecha de envío sin hora, como en la tabla de solicitudes. */
  protected formatSentDate(value: string): string {
    return formatDate(value, DATE_FORMAT, LOCALE);
  }

  /** Período solicitado, p. ej. "01/12/2026 – 05/12/2026", o un solo día. */
  protected formatPeriod(request: HrRequest): string {
    return formatDateRange(request.startDate, request.endDate);
  }

  protected getPosition(position?: string | null): string {
    return position ?? 'Sin puesto';
  }

  protected getDepartment(department?: string | null): string {
    return department ?? 'Sin departamento';
  }

  protected get startDateError(): string {
    const control = this.requestForm.controls.startDate;

    if (!control.touched || control.valid) {
      return '';
    }

    return control.hasError('pastDate')
      ? 'La fecha de inicio no puede ser anterior a hoy.'
      : 'La fecha de inicio es obligatoria.';
  }

  protected get endDateError(): string {
    const control = this.requestForm.controls.endDate;

    if (!control.touched) {
      return '';
    }

    if (control.hasError('required')) {
      return 'La fecha de fin es obligatoria.';
    }

    return this.requestForm.hasError('endBeforeStart')
      ? 'La fecha de fin no puede ser anterior a la de inicio.'
      : '';
  }

  protected get descriptionError(): string {
    const control = this.requestForm.controls.description;

    return control.touched && control.invalid ? 'La descripción es obligatoria.' : '';
  }

  // ---------- Estado derivado para la plantilla ----------

  protected readonly totalPages = computed(() => this.pageInfo()?.totalPages ?? 0);
  protected readonly hasRequests = computed(() => this.requests().length > 0);
  protected readonly hasPagination = computed(() => this.totalPages() > 1);
  protected readonly currentPageNumber = computed(() => this.currentPage() + 1);
  protected readonly isFirstPage = computed(() => this.currentPage() === 0);
  protected readonly isLastPage = computed(() => this.currentPage() + 1 >= this.totalPages());

  /** Error de acción mostrado en la página cuando no hay formulario ni detalle abiertos. */
  protected readonly pageError = computed(
    () => !!this.actionError() && !this.selectedRequest() && !this.showForm(),
  );

  protected readonly canDecideSelected = computed(
    () => this.canDecide && this.selectedRequest()?.status === 'PENDING',
  );

  // ---------- Consulta ----------

  protected loadRequests(): void {
    this.isLoading.set(true);
    this.loadError.set('');

    this.hrRequestsService
      .getRequests({
        page: this.currentPage(),
        ...(this.statusFilter() && { status: this.statusFilter() as HrRequestStatusType }),
        ...(this.typeFilter() && { type: this.typeFilter() as HrRequestType }),
        ...(this.sortDirection() !== 'DESC' && { sortDirection: this.sortDirection() }),
      })
      .subscribe({
        next: (response) => {
          this.requests.set(response.content);
          this.pageInfo.set(response.page);
          this.isLoading.set(false);
        },
        error: (error: HttpErrorResponse) => {
          this.loadError.set(this.getErrorMessage(error, 'No se pudieron cargar las solicitudes.'));
          this.isLoading.set(false);
        },
      });
  }

  /** Obtiene los totales por estado mediante la metadata de paginación. */
  private loadSummary(): void {
    forkJoin({
      total: this.hrRequestsService.getRequests({ size: 1 }),
      pending: this.hrRequestsService.getRequests({ size: 1, status: 'PENDING' }),
      approved: this.hrRequestsService.getRequests({ size: 1, status: 'APPROVED' }),
      rejected: this.hrRequestsService.getRequests({ size: 1, status: 'REJECTED' }),
    }).subscribe({
      next: (result) =>
        this.summary.set({
          total: result.total.page.totalElements,
          pending: result.pending.page.totalElements,
          approved: result.approved.page.totalElements,
          rejected: result.rejected.page.totalElements,
        }),
      error: () => {
        // El resumen es informativo: ante un fallo se conservan los últimos valores
        // y se evita un error no controlado. La lista principal maneja sus propios errores.
      },
    });
  }

  /**
   * Filtra desde las tarjetas de resumen: la tarea principal de Capital Humano (CCHH) es atender lo
   * pendiente, así que llegar ahí debe costar un solo clic. Volver a pulsar la tarjeta
   * activa (o "Total") quita el filtro.
   */
  protected filterByStatus(status: HrRequestStatusType | ''): void {
    const next = status && this.statusFilter() === status ? '' : status;

    if (next === this.statusFilter()) {
      return;
    }

    this.statusFilter.set(next);
    this.currentPage.set(0);
    this.loadRequests();
  }

  protected isStatusFilter(status: HrRequestStatusType | ''): boolean {
    return this.statusFilter() === status;
  }

  protected getStatusFilterHint(status: HrRequestStatusType | ''): string {
    if (!this.isStatusFilter(status)) {
      return '';
    }

    return status ? 'Filtrando la lista' : 'Mostrando todas';
  }

  protected onTypeFilterChange(value: string): void {
    const next = value as HrRequestType | '';

    if (next === this.typeFilter()) {
      return;
    }

    this.typeFilter.set(next);
    this.currentPage.set(0);
    this.loadRequests();
  }

  protected onSortChange(value: string): void {
    const next: SortDirection = value === 'ASC' ? 'ASC' : 'DESC';

    if (next === this.sortDirection()) {
      return;
    }

    this.sortDirection.set(next);
    this.currentPage.set(0);
    this.loadRequests();
  }

  protected resetFilters(): void {
    this.statusFilter.set('');
    this.typeFilter.set('');
    this.sortDirection.set('DESC');
    this.currentPage.set(0);
    this.loadRequests();
  }

  protected previousPage(): void {
    this.goToPage(this.currentPage() - 1);
  }

  protected nextPage(): void {
    this.goToPage(this.currentPage() + 1);
  }

  private goToPage(page: number): void {
    if (page < 0 || page >= this.totalPages()) {
      return;
    }

    this.currentPage.set(page);
    this.loadRequests();
  }

  // ---------- Detalle ----------

  protected viewRequest(request: HrRequest): void {
    this.actionError.set('');
    this.successMessage.set('');
    this.decisionResponse.reset('');

    // Se abre de inmediato con los datos de la tarjeta (misma estructura que el detalle)
    // y luego se refresca con la versión más reciente del backend.
    this.selectedRequest.set(request);

    this.hrRequestsService.getRequestById(request.id).subscribe({
      next: (detail) => this.selectedRequest.set(detail),
      error: (error: HttpErrorResponse) =>
        this.actionError.set(this.getErrorMessage(error, 'No se pudo cargar la solicitud.')),
    });
  }

  protected closeDetail(): void {
    this.selectedRequest.set(null);
    this.actionError.set('');
  }

  // ---------- Creación ----------

  protected openForm(): void {
    this.successMessage.set('');
    this.actionError.set('');
    this.resetForm();
    this.showForm.set(true);
  }

  protected closeForm(): void {
    if (this.isSaving()) {
      return;
    }

    this.showForm.set(false);
    this.resetForm();
    this.actionError.set('');
  }

  private resetForm(): void {
    this.requestForm.reset({ type: 'VACATION', startDate: '', endDate: '', description: '' });
    this.refreshMinDate();
  }

  protected submitRequest(): void {
    if (this.isSaving()) {
      return;
    }

    if (this.requestForm.invalid) {
      this.requestForm.markAllAsTouched();
      return;
    }

    const { type, startDate, endDate, description } = this.requestForm.getRawValue();
    const body = { type, startDate, endDate, description: description.trim() };

    this.isSaving.set(true);
    this.actionError.set('');

    this.hrRequestsService.createRequest(body).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.showForm.set(false);
        this.resetForm();
        this.successMessage.set('Tu solicitud se registró correctamente y está pendiente.');
        this.currentPage.set(0);
        this.loadRequests();
        this.loadSummary();
      },
      error: (error: HttpErrorResponse) => {
        this.isSaving.set(false);
        this.actionError.set(this.getErrorMessage(error, 'No se pudo registrar la solicitud.'));
      },
    });
  }

  // ---------- Aprobación / rechazo ----------

  protected decide(action: 'approve' | 'reject'): void {
    const request = this.selectedRequest();

    if (!request || this.isSaving()) {
      return;
    }

    const response = this.decisionResponse.value.trim();
    const body = response ? { response } : {};
    const operation =
      action === 'approve'
        ? this.hrRequestsService.approveRequest(request.id, body)
        : this.hrRequestsService.rejectRequest(request.id, body);

    this.isSaving.set(true);
    this.decisionAction.set(action);
    this.actionError.set('');
    this.successMessage.set('');

    operation.subscribe({
      next: (updated) => {
        this.isSaving.set(false);
        this.decisionAction.set(null);
        this.selectedRequest.set(updated);
        this.decisionResponse.reset('');
        this.successMessage.set(
          action === 'approve' ? 'La solicitud fue aprobada.' : 'La solicitud fue rechazada.',
        );
        this.loadRequests();
        this.loadSummary();
      },
      error: (error: HttpErrorResponse) => {
        this.isSaving.set(false);
        this.decisionAction.set(null);
        this.actionError.set(
          this.getErrorMessage(error, 'No se pudo registrar la decisión. Intenta nuevamente.'),
        );
      },
    });
  }

  // ---------- Errores ----------

  private getErrorMessage(error: HttpErrorResponse, fallback: string): string {
    return getHttpErrorMessage(error, fallback, {
      400: 'Los datos enviados no son válidos. Revisa el formulario.',
      403: 'El servidor rechazó la operación (acceso denegado).',
      404: 'La solicitud ya no existe o no se encontró.',
      409: 'La solicitud ya fue resuelta; solo se pueden decidir solicitudes pendientes.',
    });
  }
}
