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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '@core/auth/auth.service';
import { onRealtimeChange } from '@core/realtime/realtime.service';
import type { Employee } from '@features/employees/models/employee.model';
import { EmployeesService } from '@features/employees/services/employees.service';
import type {
  Checklist,
  ChecklistItem,
  ChecklistItemCreateRequest,
  OnboardingProcess,
  OnboardingStatus,
  OnboardingTask,
  PageMetadata,
} from '@features/onboarding/models/onboarding.model';
import { OnboardingService } from '@features/onboarding/services/onboarding.service';
import { EmployeeProfile } from '@shared/components/employee-profile/employee-profile';
import { EmptyState } from '@shared/components/empty-state/empty-state';
import { LoadingState } from '@shared/components/loading-state/loading-state';
import { PageHeader } from '@shared/components/page-header/page-header';
import { StatCard } from '@shared/components/stat-card/stat-card';
import { getBackendDetail, getHttpErrorMessage } from '@shared/http-errors';
import { RecentlyCreated } from '@shared/services/recently-created';
import { orderNewestFirst } from '@shared/utils';
import { notBlank } from '@shared/validators';

/** Tamaño de página alineado con el default del backend (`size`). */
const PAGE_SIZE = 10;

@Component({
  selector: 'app-onboarding',
  imports: [
    NgClass,
    ReactiveFormsModule,
    EmployeeProfile,
    EmptyState,
    LoadingState,
    PageHeader,
    StatCard,
  ],
  templateUrl: './onboarding.html',
  styleUrl: './onboarding.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Onboarding {
  private readonly destroyRef = inject(DestroyRef);
  private readonly onboardingService = inject(OnboardingService);
  private readonly employeesService = inject(EmployeesService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly recentlyCreated = inject(RecentlyCreated);

  /**
   * El backend reserva la creación y la gestión de actividades a Capital Humano (CCHH);
   * el colaborador solo consulta su propio proceso.
   */
  protected readonly canManage = this.authService.getCurrentUser()?.role !== 'COLLABORATOR';

  // ---------- Consulta ----------

  protected readonly processes = signal<OnboardingProcess[]>([]);
  protected readonly pageInfo = signal<PageMetadata | null>(null);
  protected readonly currentPage = signal(0);
  protected readonly isLoading = signal(true);
  protected readonly loadError = signal('');

  protected readonly totalPages = computed(() => this.pageInfo()?.totalPages ?? 0);
  protected readonly hasPagination = computed(() => this.totalPages() > 1);
  protected readonly currentPageNumber = computed(() => this.currentPage() + 1);
  protected readonly isFirstPage = computed(() => this.currentPage() === 0);
  protected readonly isLastPage = computed(() => this.currentPage() + 1 >= this.totalPages());

  protected readonly inProgressCount = computed(
    () => this.processes().filter((process) => process.status === 'IN_PROGRESS').length,
  );

  protected readonly completedCount = computed(
    () => this.processes().filter((process) => process.status === 'COMPLETED').length,
  );

  protected readonly pendingCount = computed(
    () => this.processes().filter((process) => process.status === 'PENDING').length,
  );

  protected readonly isEmpty = computed(() => this.processes().length === 0);

  /** Pestaña de estado activa: filtra qué grupos se muestran (todos por defecto). */
  protected readonly statusFilter = signal<'all' | OnboardingStatus>('all');

  protected setStatusFilter(status: 'all' | OnboardingStatus): void {
    this.statusFilter.set(status);
  }

  protected isStatusFilter(status: 'all' | OnboardingStatus): boolean {
    return this.statusFilter() === status;
  }

  /**
   * Procesos de la página actual según la pestaña de estado activa ("Todos" no
   * filtra); se muestran en una sola tabla, sin dividir por estado.
   */
  protected readonly filteredProcesses = computed<OnboardingProcess[]>(() => {
    const filter = this.statusFilter();
    const ordered = orderNewestFirst(this.processes(), this.recentlyCreated.ids('onboarding'));

    return filter === 'all' ? ordered : ordered.filter((process) => process.status === filter);
  });

  protected readonly hasNoFilterMatches = computed(
    () => !this.isEmpty() && this.filteredProcesses().length === 0,
  );

  // ---------- Creación de incorporación ----------

  protected readonly showForm = signal(false);
  protected readonly isSaving = signal(false);
  protected readonly actionError = signal('');
  protected readonly successMessage = signal('');

  protected readonly employees = signal<Employee[]>([]);
  protected readonly isLoadingEmployees = signal(false);
  protected readonly employeesError = signal('');
  private employeesLoaded = false;

  /** Empleados que todavía no tienen un checklist (la BD es 1:1). */
  protected readonly availableEmployees = computed(() => {
    const employeesWithChecklist = new Set(this.processes().map((process) => process.employeeId));

    return this.employees().filter((employee) => !employeesWithChecklist.has(employee.id));
  });

  protected readonly hasNoAvailableEmployees = computed(
    () =>
      !this.isLoadingEmployees() &&
      !this.employeesError() &&
      this.availableEmployees().length === 0,
  );

  protected readonly onboardingForm = this.formBuilder.nonNullable.group({
    employeeId: ['', Validators.required],
  });

  private readonly onboardingFormStatus = toSignal(this.onboardingForm.statusChanges, {
    initialValue: this.onboardingForm.status,
  });

  protected readonly isCreateDisabled = computed(
    () => this.isSaving() || this.isLoadingEmployees() || this.onboardingFormStatus() !== 'VALID',
  );

  // ---------- Gestión del proceso seleccionado ----------

  protected readonly selectedProcess = signal<OnboardingProcess | null>(null);
  protected readonly managementError = signal('');
  protected readonly busyTaskId = signal<string | null>(null);

  // ---------- Modal de actividades ----------

  protected readonly showTaskModal = signal(false);
  protected readonly isCreatingTask = signal(false);
  protected readonly taskModalError = signal('');

  protected readonly taskForm = this.formBuilder.nonNullable.group({
    title: ['', [Validators.required, notBlank]],
    description: [''],
  });

  private readonly taskFormStatus = toSignal(this.taskForm.statusChanges, {
    initialValue: this.taskForm.status,
  });

  protected readonly isTaskSubmitDisabled = computed(
    () => this.isCreatingTask() || this.taskFormStatus() !== 'VALID',
  );

  protected get isTaskTitleInvalid(): boolean {
    return this.taskForm.controls.title.touched && this.taskForm.controls.title.invalid;
  }

  constructor() {
    this.loadProcesses();

    onRealtimeChange('onboarding', (event) => {
      this.loadProcesses();

      if (event.resourceId && this.selectedProcess()?.id === event.resourceId) {
        this.refreshChecklist(event.resourceId);
      }
    });
  }

  // ---------- Presentación ----------

  protected getStatusLabel(status: OnboardingStatus): string {
    const labels: Record<OnboardingStatus, string> = {
      PENDING: 'Pendiente',
      IN_PROGRESS: 'En progreso',
      COMPLETED: 'Completado',
    };

    return labels[status];
  }

  protected getStatusClasses(status: OnboardingStatus): string[] {
    const classes: Record<OnboardingStatus, string[]> = {
      PENDING: ['badge-soft-warning'],
      IN_PROGRESS: ['badge-soft-primary'],
      COMPLETED: ['badge-soft-success'],
    };

    return classes[status];
  }

  protected getTaskIconClasses(completed: boolean): string[] {
    return completed ? ['bi-check-circle-fill', 'text-success'] : ['bi-circle', 'text-secondary'];
  }

  protected isComplete(process: OnboardingProcess): boolean {
    return process.progress >= 100;
  }

  protected getProgressLabel(employeeName: string): string {
    return `Progreso de ${employeeName}`;
  }

  protected getDetailAriaLabel(process: OnboardingProcess): string {
    return `Ver detalles de la incorporación de ${process.employeeName}`;
  }

  protected getDepartmentLabel(process: OnboardingProcess): string {
    return process.department || '—';
  }

  protected getCompletedTaskCount(process: OnboardingProcess): number {
    return process.tasks.filter((task) => task.completed).length;
  }

  protected hasNoTasks(process: OnboardingProcess): boolean {
    return process.tasks.length === 0;
  }

  /** Hay una actividad en proceso: se deshabilitan todos los botones de acción. */
  protected readonly isAnyTaskBusy = computed(() => this.busyTaskId() !== null);

  protected isTaskBusy(task: OnboardingTask): boolean {
    return this.busyTaskId() === task.id;
  }

  protected canCompleteTask(process: OnboardingProcess, task: OnboardingTask): boolean {
    return this.canManage && !task.completed && process.status !== 'COMPLETED';
  }

  // ---------- Consulta ----------

  protected loadProcesses(): void {
    this.isLoading.set(true);
    this.loadError.set('');

    this.onboardingService.getChecklists(this.currentPage(), PAGE_SIZE).subscribe({
      next: (page) => {
        this.processes.set(page.content.map((checklist) => this.toProcess(checklist)));
        this.pageInfo.set(page.page);
        this.isLoading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.loadError.set(
          this.getErrorMessage(error, 'No se pudieron cargar los procesos de incorporación.'),
        );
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
    this.loadProcesses();
  }

  /** Sustituye el proceso actualizado en el listado y en el panel si está abierto. */
  private applyUpdate(updated: OnboardingProcess): void {
    this.processes.update((processes) =>
      processes.map((process) => (process.id === updated.id ? updated : process)),
    );
    this.selectedProcess.update((process) => (process?.id === updated.id ? updated : process));
  }

  // ---------- Creación de incorporación ----------

  protected get employeeError(): string {
    const control = this.onboardingForm.controls.employeeId;

    return control.touched && control.invalid ? 'Selecciona un colaborador.' : '';
  }

  protected openForm(): void {
    if (!this.canManage || this.isSaving()) {
      return;
    }

    this.successMessage.set('');
    this.actionError.set('');
    this.selectedProcess.set(null);
    this.onboardingForm.reset({ employeeId: '' });
    this.showForm.set(true);
    this.loadEmployees();
  }

  protected closeForm(): void {
    if (this.isSaving()) {
      return;
    }

    this.showForm.set(false);
    this.onboardingForm.reset({ employeeId: '' });
    this.actionError.set('');
  }

  /** Cierra el modal de creación solo si el clic fue en el fondo, no dentro del diálogo. */
  protected onCreateBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeForm();
    }
  }

  protected retryEmployees(): void {
    if (this.isLoadingEmployees()) {
      return;
    }

    this.employeesLoaded = false;
    this.loadEmployees();
  }

  private loadEmployees(): void {
    if (this.employeesLoaded || this.isLoadingEmployees()) {
      return;
    }

    this.isLoadingEmployees.set(true);
    this.employeesError.set('');

    this.employeesService
      .getEmployees({ excludeSelf: true })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.employees.set(page.content);
          this.employeesLoaded = true;
          this.isLoadingEmployees.set(false);
        },
        error: (error: HttpErrorResponse) => {
          this.employeesError.set(
            this.getErrorMessage(error, 'No se pudieron cargar los colaboradores.'),
          );
          this.isLoadingEmployees.set(false);
        },
      });
  }

  protected submitOnboarding(): void {
    if (!this.canManage || !this.showForm() || this.isSaving()) {
      return;
    }

    if (this.onboardingForm.invalid) {
      this.onboardingForm.markAllAsTouched();
      return;
    }

    const { employeeId } = this.onboardingForm.getRawValue();

    this.isSaving.set(true);
    this.actionError.set('');

    this.onboardingService.createChecklist({ employeeId }).subscribe({
      next: (checklist) => {
        const created = this.toProcess(checklist);
        this.recentlyCreated.add('onboarding', created.id);

        this.processes.update((processes) => [created, ...processes]);
        this.isSaving.set(false);
        this.showForm.set(false);
        this.onboardingForm.reset({ employeeId: '' });
        this.successMessage.set('El proceso de incorporación se creó correctamente.');
      },
      error: (error: HttpErrorResponse) => {
        this.isSaving.set(false);
        this.actionError.set(this.getErrorMessage(error, 'No se pudo crear el proceso.'));
      },
    });
  }

  // ---------- Gestión ----------

  protected openManagement(process: OnboardingProcess): void {
    this.successMessage.set('');
    this.managementError.set('');
    this.showForm.set(false);
    this.selectedProcess.set(process);
  }

  /** El botón "Ver detalles" está dentro de la fila clicable: evita abrir el detalle dos veces. */
  protected onProcessLinkClick(event: Event, process: OnboardingProcess): void {
    event.stopPropagation();
    this.openManagement(process);
  }

  protected closeManagement(): void {
    if (this.busyTaskId() !== null || this.isCreatingTask()) {
      return;
    }

    this.selectedProcess.set(null);
    this.managementError.set('');
  }

  protected completeTask(task: OnboardingTask): void {
    const process = this.selectedProcess();

    if (!this.canManage || !process || this.busyTaskId() !== null) {
      return;
    }

    this.busyTaskId.set(task.id);
    this.managementError.set('');

    this.onboardingService
      .updateChecklistItem(process.id, task.id, { completed: true })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (item) => {
          this.busyTaskId.set(null);
          this.applyTaskUpdate(process.id, item);
          this.successMessage.set('La actividad se marcó como completada.');
          this.refreshChecklist(process.id);
        },
        error: (error: HttpErrorResponse) => {
          this.busyTaskId.set(null);
          this.managementError.set(
            this.getErrorMessage(error, 'No se pudo completar la actividad.'),
          );
        },
      });
  }

  // ---------- Agregar actividad ----------

  protected openTaskModal(): void {
    if (!this.canManage || !this.selectedProcess()) {
      return;
    }

    this.successMessage.set('');
    this.taskModalError.set('');
    this.taskForm.reset({ title: '', description: '' });
    this.showTaskModal.set(true);
  }

  protected closeTaskModal(): void {
    if (this.isCreatingTask()) {
      return;
    }

    this.showTaskModal.set(false);
    this.taskModalError.set('');
    this.taskForm.reset({ title: '', description: '' });
  }

  /** Cierra el modal de actividad solo si el clic fue en el fondo. */
  protected onTaskModalBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeTaskModal();
    }
  }

  protected createTask(): void {
    const process = this.selectedProcess();

    if (!this.canManage || !process || this.isCreatingTask()) {
      return;
    }

    if (this.taskForm.invalid) {
      this.taskForm.markAllAsTouched();
      return;
    }

    const values = this.taskForm.getRawValue();

    const title = values.title.trim();
    const description = values.description.trim();
    const body: ChecklistItemCreateRequest = {
      title,
      ...(description && { description }),
    };

    this.isCreatingTask.set(true);
    this.taskModalError.set('');

    this.onboardingService
      .createChecklistItem(process.id, body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (item) => {
          this.isCreatingTask.set(false);
          this.showTaskModal.set(false);
          this.taskForm.reset({ title: '', description: '' });

          this.applyTaskCreate(process.id, item);
          this.successMessage.set('La actividad se agregó correctamente.');

          // Actualiza el estado del proceso con el valor calculado por el backend.
          this.refreshChecklist(process.id);
        },
        error: (error: HttpErrorResponse) => {
          this.isCreatingTask.set(false);
          this.taskModalError.set(this.getErrorMessage(error, 'No se pudo agregar la actividad.'));
        },
      });
  }

  /** Agrega la actividad creada al listado sin esperar una nueva consulta. */
  private applyTaskCreate(checklistId: string, item: ChecklistItem): void {
    const update = (process: OnboardingProcess): OnboardingProcess => {
      if (process.id !== checklistId) {
        return process;
      }

      const tasks = [...process.tasks, this.toTask(item)];

      return {
        ...process,
        tasks,
        progress: this.calculateProgress(tasks, process.status),
      };
    };

    this.processes.update((processes) => processes.map(update));
    this.selectedProcess.update((process) => (process ? update(process) : process));
  }

  /** Refresca el checklist para reflejar el estado calculado por el backend. */
  private refreshChecklist(checklistId: string): void {
    this.onboardingService
      .getChecklistById(checklistId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (checklist) => this.applyUpdate(this.toProcess(checklist)),
        error: () => {
          // La actividad ya se guardó; si falla el refresco se conserva el estado local.
        },
      });
  }

  private applyTaskUpdate(checklistId: string, item: ChecklistItem): void {
    const update = (process: OnboardingProcess): OnboardingProcess => {
      if (process.id !== checklistId) {
        return process;
      }

      const tasks = process.tasks.map((task) => (task.id === item.id ? this.toTask(item) : task));

      return {
        ...process,
        tasks,
        progress: this.calculateProgress(tasks, process.status),
      };
    };

    this.processes.update((processes) => processes.map(update));
    this.selectedProcess.update((process) => (process ? update(process) : process));
  }

  // ---------- Mapeo del contrato a la vista ----------

  private toProcess(checklist: Checklist): OnboardingProcess {
    const tasks = checklist.items.map((item) => this.toTask(item));

    return {
      id: checklist.id,
      employeeId: checklist.employee.id,
      employeeName: checklist.employee.fullName,
      employeeEmail: checklist.employee.email,
      employeeAvatarUrl: checklist.employee.avatarUrl ?? null,
      position: checklist.employee.position?.trim() || 'Sin puesto asignado',
      department: checklist.employee.department?.trim() ?? '',
      status: checklist.status,
      progress: this.calculateProgress(tasks, checklist.status),
      tasks,
      createdAt: checklist.createdAt,
    };
  }

  private toTask(item: ChecklistItem): OnboardingTask {
    return {
      id: item.id,
      title: item.title,
      description: item.description ?? '',
      completed: item.completed,
      completedAt: item.completedAt,
    };
  }

  private calculateProgress(tasks: OnboardingTask[], status: OnboardingStatus): number {
    if (status === 'COMPLETED') {
      return 100;
    }

    if (tasks.length === 0) {
      return 0;
    }

    const completed = tasks.filter((task) => task.completed).length;

    return Math.round((completed / tasks.length) * 100);
  }

  // ---------- Errores ----------

  private getErrorMessage(error: HttpErrorResponse, fallback: string): string {
    // En otros errores del cliente (4xx sin mensaje propio) se muestra el detalle del backend.
    const clientErrorFallback =
      error.status >= 400 && error.status < 500 ? (getBackendDetail(error) ?? fallback) : fallback;

    return getHttpErrorMessage(error, clientErrorFallback, {
      400: 'Los datos no son válidos. Revisa la información capturada.',
      403: 'No tienes permisos para gestionar este proceso.',
      404: 'El proceso de incorporación no existe o no se encontró.',
      409: 'Ya existe un proceso para ese colaborador o la operación no es posible en el estado actual.',
    });
  }
}
