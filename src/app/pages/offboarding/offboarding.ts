import { NgClass } from '@angular/common';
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
import {
  DEACTIVATION_REASON_LABELS,
  type Employee,
} from '@features/employees/models/employee.model';
import type {
  OffboardingCase,
  OffboardingChecklist,
  OffboardingChecklistItem,
  OffboardingStatus,
  PageMetadata,
} from '@features/offboarding/models/offboarding.model';
import { OffboardingService } from '@features/offboarding/services/offboarding.service';
import { EmployeeProfile } from '@shared/components/employee-profile/employee-profile';
import { EmptyState } from '@shared/components/empty-state/empty-state';
import { LoadingState } from '@shared/components/loading-state/loading-state';
import { PageHeader } from '@shared/components/page-header/page-header';
import { StatCard } from '@shared/components/stat-card/stat-card';
import { getBackendDetail, getHttpErrorMessage } from '@shared/http-errors';

/** Tamaño de página alineado con el default del backend (`size`). */
const PAGE_SIZE = 10;

@Component({
  selector: 'app-offboarding',
  imports: [NgClass, EmployeeProfile, EmptyState, LoadingState, PageHeader, StatCard],
  templateUrl: './offboarding.html',
  styleUrl: './offboarding.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Offboarding {
  private readonly destroyRef = inject(DestroyRef);
  private readonly offboardingService = inject(OffboardingService);

  // ---------- Consulta ----------

  protected readonly cases = signal<OffboardingCase[]>([]);
  protected readonly pageInfo = signal<PageMetadata | null>(null);
  protected readonly currentPage = signal(0);
  protected readonly isLoading = signal(true);
  protected readonly loadError = signal('');
  protected readonly successMessage = signal('');

  protected readonly totalPages = computed(() => this.pageInfo()?.totalPages ?? 0);
  protected readonly hasPagination = computed(() => this.totalPages() > 1);
  protected readonly currentPageNumber = computed(() => this.currentPage() + 1);
  protected readonly isFirstPage = computed(() => this.currentPage() === 0);
  protected readonly isLastPage = computed(() => this.currentPage() + 1 >= this.totalPages());

  protected readonly pendingCount = computed(
    () => this.cases().filter((item) => item.status === 'PENDING').length,
  );

  protected readonly inProgressCount = computed(
    () => this.cases().filter((item) => item.status === 'IN_PROGRESS').length,
  );

  protected readonly completedCount = computed(
    () => this.cases().filter((item) => item.status === 'COMPLETED').length,
  );

  protected readonly isEmpty = computed(() => this.cases().length === 0);

  /** Pestaña de estado activa: filtra qué casos se muestran ("Todos" no filtra). */
  protected readonly statusFilter = signal<'all' | OffboardingStatus>('all');

  protected setStatusFilter(status: 'all' | OffboardingStatus): void {
    this.statusFilter.set(status);
  }

  protected isStatusFilter(status: 'all' | OffboardingStatus): boolean {
    return this.statusFilter() === status;
  }

  /** Casos de la página actual, más recientes primero, según la pestaña de estado activa. */
  protected readonly filteredCases = computed<OffboardingCase[]>(() => {
    const filter = this.statusFilter();
    const ordered = [...this.cases()].sort((first, second) =>
      second.createdAt.localeCompare(first.createdAt),
    );

    return filter === 'all' ? ordered : ordered.filter((item) => item.status === filter);
  });

  protected readonly hasNoFilterMatches = computed(
    () => !this.isEmpty() && this.filteredCases().length === 0,
  );

  // ---------- Detalle ----------

  protected readonly selectedCase = signal<OffboardingCase | null>(null);
  protected readonly managementError = signal('');
  protected readonly busyItemId = signal<string | null>(null);

  protected readonly isAnyItemBusy = computed(() => this.busyItemId() !== null);

  constructor() {
    this.loadCases();
  }

  // ---------- Presentación ----------

  protected getStatusLabel(status: OffboardingStatus): string {
    const labels: Record<OffboardingStatus, string> = {
      PENDING: 'Pendiente',
      IN_PROGRESS: 'En progreso',
      COMPLETED: 'Completado',
    };

    return labels[status];
  }

  protected getStatusClasses(status: OffboardingStatus): string[] {
    const classes: Record<OffboardingStatus, string[]> = {
      PENDING: ['badge-soft-warning'],
      IN_PROGRESS: ['badge-soft-primary'],
      COMPLETED: ['badge-soft-success'],
    };

    return classes[status];
  }

  protected getReasonLabel(reason?: Employee['deactivationReasonType']): string {
    return reason ? DEACTIVATION_REASON_LABELS[reason] : 'Sin motivo registrado';
  }

  protected getItemIconClasses(completed: boolean): string[] {
    return completed ? ['bi-check-circle-fill', 'text-success'] : ['bi-circle', 'text-secondary'];
  }

  protected isComplete(offboardingCase: OffboardingCase): boolean {
    return offboardingCase.progress >= 100;
  }

  protected getProgressLabel(employeeName: string): string {
    return `Progreso de la baja de ${employeeName}`;
  }

  protected getDetailAriaLabel(offboardingCase: OffboardingCase): string {
    return `Ver el checklist de baja de ${offboardingCase.employeeName}`;
  }

  protected getCompletedItemCount(offboardingCase: OffboardingCase): number {
    return offboardingCase.items.filter((item) => item.completed).length;
  }

  protected isItemBusy(item: OffboardingChecklistItem): boolean {
    return this.busyItemId() === item.id;
  }

  // ---------- Consulta ----------

  protected loadCases(): void {
    this.isLoading.set(true);
    this.loadError.set('');

    this.offboardingService
      .getChecklists(this.currentPage(), PAGE_SIZE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.cases.set(page.content.map((checklist) => this.toCase(checklist)));
          this.pageInfo.set(page.page);
          this.isLoading.set(false);
        },
        error: (error: HttpErrorResponse) => {
          this.loadError.set(this.getErrorMessage(error, 'No se pudieron cargar las bajas.'));
          this.isLoading.set(false);
        },
      });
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
    this.loadCases();
  }

  // ---------- Gestión del caso seleccionado ----------

  protected openManagement(offboardingCase: OffboardingCase): void {
    this.successMessage.set('');
    this.managementError.set('');
    this.selectedCase.set(offboardingCase);
  }

  /** El botón "Ver detalles" está dentro de la fila clicable: evita abrir el detalle dos veces. */
  protected onCaseLinkClick(event: Event, offboardingCase: OffboardingCase): void {
    event.stopPropagation();
    this.openManagement(offboardingCase);
  }

  protected closeManagement(): void {
    if (this.busyItemId() !== null) {
      return;
    }

    this.selectedCase.set(null);
    this.managementError.set('');
  }

  /** Marca el paso como completado o incompleto; el estado del checklist lo recalcula el backend. */
  protected toggleItem(item: OffboardingChecklistItem): void {
    const offboardingCase = this.selectedCase();

    if (!offboardingCase || this.busyItemId() !== null) {
      return;
    }

    this.busyItemId.set(item.id);
    this.managementError.set('');

    this.offboardingService
      .updateChecklistItem(offboardingCase.id, item.id, { completed: !item.completed })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busyItemId.set(null);
          this.refreshChecklist(offboardingCase.id);
        },
        error: (error: HttpErrorResponse) => {
          this.busyItemId.set(null);
          this.managementError.set(this.getErrorMessage(error, 'No se pudo actualizar el paso.'));
        },
      });
  }

  /** Refresca el checklist para reflejar el estado calculado por el backend. */
  private refreshChecklist(checklistId: string): void {
    this.offboardingService
      .getChecklistById(checklistId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (checklist) => this.applyUpdate(this.toCase(checklist)),
        error: () => {
          // El paso ya se guardó; si falla el refresco se conserva el estado local.
        },
      });
  }

  /** Sustituye el caso actualizado en el listado y en el panel si está abierto. */
  private applyUpdate(updated: OffboardingCase): void {
    this.cases.update((cases) => cases.map((item) => (item.id === updated.id ? updated : item)));
    this.selectedCase.update((current) => (current?.id === updated.id ? updated : current));
  }

  // ---------- Mapeo del contrato a la vista ----------

  private toCase(checklist: OffboardingChecklist): OffboardingCase {
    const items = checklist.items;

    return {
      id: checklist.id,
      employeeName: checklist.employee.fullName,
      employeeEmail: checklist.employee.email,
      employeeAvatarUrl: checklist.employee.avatarUrl ?? null,
      position: checklist.employee.position?.trim() || 'Sin puesto asignado',
      department: checklist.employee.department?.trim() ?? '',
      reasonType: checklist.employee.deactivationReasonType,
      reasonDetail: checklist.employee.deactivationReasonDetail,
      status: checklist.status,
      progress: this.calculateProgress(items, checklist.status),
      items,
      createdAt: checklist.createdAt,
    };
  }

  private calculateProgress(items: OffboardingChecklistItem[], status: OffboardingStatus): number {
    if (status === 'COMPLETED') {
      return 100;
    }

    if (items.length === 0) {
      return 0;
    }

    const completed = items.filter((item) => item.completed).length;

    return Math.round((completed / items.length) * 100);
  }

  // ---------- Errores ----------

  private getErrorMessage(error: HttpErrorResponse, fallback: string): string {
    // En otros errores del cliente (4xx sin mensaje propio) se muestra el detalle del backend.
    const clientErrorFallback =
      error.status >= 400 && error.status < 500 ? (getBackendDetail(error) ?? fallback) : fallback;

    return getHttpErrorMessage(error, clientErrorFallback, {
      403: 'No tienes permisos para consultar las bajas.',
      404: 'La baja no existe o no se encontró.',
    });
  }
}
