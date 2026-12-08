import {
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Renderer2,
  signal,
  viewChild,
} from '@angular/core';
import type { ElementRef } from '@angular/core';
import type { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { EMPTY, expand, finalize, reduce } from 'rxjs';
import type { Observable } from 'rxjs';
import { EmployeesService } from '@features/employees/services/employees.service';
import {
  DEACTIVATION_REASON_LABELS,
  ROLE_LABELS,
  type DeactivationReasonType,
  type Employee,
  type EmployeeCreated,
  type EmployeePage,
  type EmployeeRequest,
  type EmployeeUpdateRequest,
  type UserRole,
} from '@features/employees/models/employee.model';
import { EmployeeProfile } from '@shared/components/employee-profile/employee-profile';
import { EmptyState } from '@shared/components/empty-state/empty-state';
import { LoadingState } from '@shared/components/loading-state/loading-state';
import { PageHeader } from '@shared/components/page-header/page-header';
import { onRealtimeChange } from '@core/realtime/realtime.service';
import { getHttpErrorMessage } from '@shared/http-errors';
import { RecentlyCreated } from '@shared/services/recently-created';
import { hashString, orderNewestFirst, type Tone } from '@shared/utils';
import { EMAIL_PATTERN, noEdgeWhitespace, notBlank } from '@shared/validators';

const PHONE_PATTERN = /^\d{10}$/;
/**
 * El directorio se trae completo (el backend no soporta búsqueda/filtro/orden
 * en servidor, así que todo eso se resuelve en el cliente), paginando en
 * llamadas de este tamaño en vez de pedirlo todo de una sola vez.
 */
const EMPLOYEES_FETCH_PAGE_SIZE = 200;
/** Resguardo ante una respuesta inconsistente del backend: nunca se pide más de estas páginas. */
const MAX_EMPLOYEES_FETCH_PAGES = 50;
const PAGE_SIZE = 10;

const FORBIDDEN_MESSAGE =
  'El servidor rechazó la operación (acceso denegado). Si el problema continúa, vuelve a iniciar sesión o contacta a Capital Humano (CCHH).';

type SortOption = 'name-asc' | 'name-desc' | 'department-asc' | 'recent';

@Component({
  selector: 'app-employees',
  imports: [EmployeeProfile, EmptyState, LoadingState, PageHeader, ReactiveFormsModule],
  templateUrl: './employees.html',
  styleUrl: './employees.scss',
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'closeActionsMenu(true)',
    // El menú usa `position: fixed` calculada una sola vez al abrirlo: si la página
    // se desplaza sin que el usuario cierre el menú, se cierra para no dejarlo
    // visualmente desacoplado del botón que lo abrió.
    '(window:scroll)': 'closeActionsMenu()',
  },
})
export class Employees {
  private readonly employeesService = inject(EmployeesService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly recentlyCreated = inject(RecentlyCreated);
  private readonly renderer = inject(Renderer2);

  /** Directorio completo (todos los estados); los filtros se aplican en el cliente. */
  readonly employees = signal<Employee[]>([]);

  readonly searchTerm = signal('');
  readonly departmentFilter = signal('');
  readonly roleFilter = signal<UserRole | ''>('');
  readonly sortOption = signal<SortOption>('name-asc');
  readonly currentPage = signal(0);

  readonly activeActionsEmployee = signal<Employee | null>(null);
  readonly actionsMenuPosition = signal<{ top: number; left: number } | null>(null);
  /** Referencia al `<div>` del menú (solo existe en el DOM mientras está abierto). */
  private readonly actionsMenuElement = viewChild<ElementRef<HTMLElement>>('actionsMenu');
  readonly pendingDeactivation = signal<Employee | null>(null);
  readonly isDeactivating = signal(false);
  readonly deactivationError = signal('');

  /** `true` si el backend tiene más empleados de los que trae `loadEmployees()` (ver ALL_EMPLOYEES_PAGE_SIZE). */
  readonly isDirectoryTruncated = signal(false);

  readonly departmentOptions = computed(() => {
    const departments = new Set<string>();

    for (const employee of this.employees()) {
      const department = employee.department?.trim();

      if (department) {
        departments.add(department);
      }
    }

    return Array.from(departments).sort((first, second) => first.localeCompare(second, 'es'));
  });

  /** Orden de aplicación: búsqueda → departamento → rol → orden. */
  readonly filteredEmployees = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const department = this.departmentFilter();
    const role = this.roleFilter();

    let list = this.employees();

    if (term) {
      list = list.filter((employee) => this.matchesSearch(employee, term));
    }

    if (department) {
      list = list.filter((employee) => employee.department?.trim() === department);
    }

    if (role) {
      list = list.filter((employee) => employee.role === role);
    }

    return this.sortEmployees(list, this.sortOption());
  });

  readonly totalFilteredCount = computed(() => this.filteredEmployees().length);
  readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.totalFilteredCount() / PAGE_SIZE)),
  );
  readonly hasPagination = computed(() => this.totalPages() > 1);
  readonly currentPageNumber = computed(() => this.currentPage() + 1);
  readonly isFirstPage = computed(() => this.currentPage() === 0);
  readonly isLastPage = computed(() => this.currentPage() + 1 >= this.totalPages());

  readonly pagedEmployees = computed(() => {
    const start = this.currentPage() * PAGE_SIZE;
    return this.filteredEmployees().slice(start, start + PAGE_SIZE);
  });

  readonly hasActiveFilters = computed(
    () => !!this.searchTerm().trim() || !!this.departmentFilter() || !!this.roleFilter(),
  );

  readonly resultsLabel = computed(() => {
    const shown = this.pagedEmployees().length;
    const total = this.totalFilteredCount();

    return `Mostrando ${shown} de ${total} empleados`;
  });

  private readonly departmentTones: Tone[] = [
    'primary',
    'success',
    'accent',
    'warning',
    'info',
    'secondary',
  ];

  selectedEmployee: Employee | null = null;
  isLoadingProfile = false;
  profileError = '';

  /** Empleado en edición; null cuando el formulario registra uno nuevo. */
  editingEmployee: Employee | null = null;
  updateSuccessMessage = '';

  showEmployeeForm = false;
  isSaving = false;
  createdEmployee: EmployeeCreated | null = null;
  readonly passwordCopied = signal(false);
  errorMessage = '';

  isLoading = false;
  loadError = '';

  /** Roles que acepta el backend; el texto en español sale de ROLE_LABELS. */
  readonly roleOptions: UserRole[] = ['COLLABORATOR', 'HUMAN_CAPITAL'];

  readonly employeeForm = this.formBuilder.nonNullable.group({
    fullName: ['', [Validators.required, notBlank, noEdgeWhitespace]],
    email: ['', [Validators.required, Validators.pattern(EMAIL_PATTERN)]],
    phoneNumber: ['', Validators.pattern(PHONE_PATTERN)],
    position: [''],
    department: [''],
    role: ['COLLABORATOR' as UserRole, Validators.required],
  });

  readonly deactivationReasonOptions: DeactivationReasonType[] = [
    'RESIGNATION',
    'TERMINATION',
    'OTHER',
  ];

  readonly deactivationForm = this.formBuilder.nonNullable.group({
    reasonType: ['' as DeactivationReasonType | '', Validators.required],
    reasonDetail: [''],
  });

  get fullNameError(): string {
    const control = this.employeeForm.controls.fullName;

    if (!control.touched || control.valid) {
      return '';
    }

    return control.hasError('required')
      ? 'El nombre completo es obligatorio.'
      : 'El nombre no debe tener espacios al inicio ni al final.';
  }

  get emailError(): string {
    const control = this.employeeForm.controls.email;

    if (!control.touched || control.valid) {
      return '';
    }

    return control.hasError('required')
      ? 'El correo electrónico es obligatorio.'
      : 'Ingresa un correo electrónico válido (ejemplo: nombre@empresa.com).';
  }

  get phoneNumberError(): string {
    const control = this.employeeForm.controls.phoneNumber;

    return control.touched && control.invalid
      ? 'El teléfono debe tener exactamente 10 dígitos numéricos.'
      : '';
  }

  get roleError(): string {
    const control = this.employeeForm.controls.role;

    return control.touched && control.invalid ? 'Selecciona un rol.' : '';
  }

  get reasonTypeError(): string {
    const control = this.deactivationForm.controls.reasonType;

    return control.touched && control.invalid ? 'Selecciona un motivo de baja.' : '';
  }

  getDeactivationReasonLabel(reason: DeactivationReasonType): string {
    return DEACTIVATION_REASON_LABELS[reason];
  }

  get isEditMode(): boolean {
    return this.editingEmployee !== null;
  }

  /** El guardado permanece deshabilitado hasta que el formulario sea válido. */
  get isEmployeeSubmitDisabled(): boolean {
    return this.isSaving || this.employeeForm.invalid;
  }

  getRoleLabel(role?: UserRole | null): string {
    return role ? (ROLE_LABELS[role] ?? role) : 'Sin rol';
  }

  getRoleBadgeClass(role: UserRole): string {
    // "Colaborador" usa el ámbar de marca de esta pantalla (ver `.employees-page`
    // en employees.scss); Capital Humano (CCHH) usa un tono distinto para no
    // confundirse con él.
    return role === 'HUMAN_CAPITAL' ? 'badge-soft-info' : 'badge-soft-primary';
  }

  getDepartmentTone(department?: string | null): Tone {
    const key = department?.trim() || 'sin-departamento';

    return this.departmentTones[hashString(key) % this.departmentTones.length];
  }

  getEmployeePosition(position?: string | null): string {
    return position ?? 'Sin puesto';
  }

  getEmployeeDepartment(department?: string | null): string {
    return department ?? 'Sin departamento';
  }

  getEmployeePhoneNumber(phoneNumber?: string | null): string {
    return phoneNumber ?? 'No disponible';
  }

  constructor() {
    this.loadEmployees();

    // El menú se posiciona con Renderer2 (no con un binding [style] en la
    // plantilla) porque la regla de lint del proyecto prohíbe estilos inline.
    effect(() => {
      const element = this.actionsMenuElement()?.nativeElement;
      const position = this.actionsMenuPosition();

      if (element && position) {
        this.renderer.setStyle(element, 'top', `${position.top}px`);
        this.renderer.setStyle(element, 'left', `${position.left}px`);
      }
    });

    // Un colaborador cambió su nombre o su foto: se refleja sin recargar la página.
    onRealtimeChange('employees', () => this.loadEmployees());
  }

  loadEmployees(): void {
    this.isLoading = true;
    this.loadError = '';

    this.fetchAllEmployees()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (this.destroyRef.destroyed) {
            return;
          }

          this.isLoading = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (response) => {
          this.employees.set(response.content);
          this.syncSelectedEmployee(response.content);
          this.isDirectoryTruncated.set(response.page.totalElements > response.content.length);
          this.currentPage.set(0);
        },
        error: (error: HttpErrorResponse) => {
          this.loadError =
            error.status === 403
              ? FORBIDDEN_MESSAGE
              : error.status === 0
                ? 'No se pudo conectar con el servidor. Verifica tu conexión.'
                : 'No se pudieron cargar los empleados. Intenta nuevamente.';
        },
      });
  }

  /** Si el detalle está abierto, toma el nombre y la foto vigentes del listado recién cargado. */
  private syncSelectedEmployee(employees: Employee[]): void {
    const selected = this.selectedEmployee;
    const fresh = selected && employees.find((employee) => employee.id === selected.id);
    if (selected && fresh) {
      this.selectedEmployee = { ...selected, fullName: fresh.fullName, avatarUrl: fresh.avatarUrl };
    }
  }

  /**
   * Pagina el directorio completo en llamadas de `EMPLOYEES_FETCH_PAGE_SIZE`
   * en vez de depender de un tamaño máximo fijo que deje empleados fuera si el
   * directorio crece. `MAX_EMPLOYEES_FETCH_PAGES` es solo un resguardo ante una
   * respuesta inconsistente del backend (`isDirectoryTruncated` avisa si se llega a él).
   */
  private fetchAllEmployees(): Observable<EmployeePage> {
    const fetchPage = (pageNumber: number): Observable<EmployeePage> =>
      this.employeesService.getEmployees({ page: pageNumber, size: EMPLOYEES_FETCH_PAGE_SIZE });

    return fetchPage(0).pipe(
      expand((page, index) =>
        index + 1 < MAX_EMPLOYEES_FETCH_PAGES &&
        page.page.totalElements > (index + 1) * EMPLOYEES_FETCH_PAGE_SIZE
          ? fetchPage(index + 1)
          : EMPTY,
      ),
      reduce((accumulated, page) => ({
        ...page,
        content: [...accumulated.content, ...page.content],
      })),
    );
  }

  private sortEmployees(list: Employee[], option: SortOption): Employee[] {
    switch (option) {
      case 'name-desc':
        return [...list].sort((first, second) =>
          second.fullName.localeCompare(first.fullName, 'es'),
        );
      case 'department-asc':
        return [...list].sort(
          (first, second) =>
            (first.department ?? '').localeCompare(second.department ?? '', 'es') ||
            first.fullName.localeCompare(second.fullName, 'es'),
        );
      case 'recent':
        return orderNewestFirst(list, this.recentlyCreated.ids('employees'));
      case 'name-asc':
      default:
        return [...list].sort((first, second) =>
          first.fullName.localeCompare(second.fullName, 'es'),
        );
    }
  }

  private matchesSearch(employee: Employee, term: string): boolean {
    return [employee.fullName, employee.email, employee.position ?? '']
      .join(' ')
      .toLowerCase()
      .includes(term);
  }

  onSearchInput(value: string): void {
    this.searchTerm.set(value);
    this.currentPage.set(0);
  }

  setDepartmentFilter(value: string): void {
    this.departmentFilter.set(value);
    this.currentPage.set(0);
  }

  setRoleFilter(value: string): void {
    const role = this.roleOptions.find((option) => option === value);
    this.roleFilter.set(role ?? '');
    this.currentPage.set(0);
  }

  setSortOption(value: string): void {
    this.sortOption.set(value as SortOption);
    this.currentPage.set(0);
  }

  readonly hasVisibleEmployees = computed(() => this.pagedEmployees().length > 0);

  clearFilters(): void {
    this.searchTerm.set('');
    this.departmentFilter.set('');
    this.roleFilter.set('');
    this.currentPage.set(0);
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
  }

  /**
   * El menú se renderiza fuera de la tabla (ver employees.html) para que el
   * scroll de `.table-responsive` no lo recorte, así que se posiciona con
   * coordenadas fijas calculadas a partir del botón que lo abrió.
   */
  toggleActionsMenu(employee: Employee, event: MouseEvent): void {
    if (this.activeActionsEmployee()?.id === employee.id) {
      this.closeActionsMenu();
      return;
    }

    const menuWidth = 190;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const left = Math.min(Math.max(8, rect.right - menuWidth), window.innerWidth - menuWidth - 8);

    this.actionsMenuPosition.set({ top: rect.bottom + 6, left });
    this.activeActionsEmployee.set(employee);
  }

  isActionsMenuOpen(employeeId: string): boolean {
    return this.activeActionsEmployee()?.id === employeeId;
  }

  getActionsMenuId(employeeId: string): string {
    return `employee-actions-${employeeId}`;
  }

  getActionsToggleAriaLabel(fullName: string): string {
    return `Más acciones para ${fullName}`;
  }

  closeActionsMenu(restoreFocus = false): void {
    const employee = this.activeActionsEmployee();

    if (!employee) {
      return;
    }

    this.activeActionsEmployee.set(null);
    this.actionsMenuPosition.set(null);

    if (restoreFocus) {
      document.getElementById(`actions-toggle-${employee.id}`)?.focus();
    }
  }

  protected onDocumentClick(event: MouseEvent): void {
    if (!this.activeActionsEmployee()) {
      return;
    }

    const target = event.target;
    const clickedInsideMenu =
      target instanceof HTMLElement &&
      (target.closest('.employee-row-actions') !== null ||
        target.closest('.employee-actions-menu') !== null);

    if (!clickedInsideMenu) {
      this.closeActionsMenu();
    }
  }

  requestDeactivation(employee: Employee): void {
    this.closeActionsMenu();
    this.deactivationError.set('');
    this.deactivationForm.reset({ reasonType: '', reasonDetail: '' });
    this.pendingDeactivation.set(employee);
  }

  cancelDeactivation(): void {
    if (this.isDeactivating()) {
      return;
    }

    this.pendingDeactivation.set(null);
    this.deactivationError.set('');
  }

  confirmDeactivation(): void {
    const employee = this.pendingDeactivation();

    if (!employee || this.isDeactivating()) {
      return;
    }

    if (this.deactivationForm.invalid) {
      this.deactivationForm.markAllAsTouched();
      return;
    }

    const { reasonType, reasonDetail } = this.deactivationForm.getRawValue();

    this.isDeactivating.set(true);
    this.deactivationError.set('');

    this.employeesService
      .deactivateEmployee(employee.id, {
        reasonType: reasonType as DeactivationReasonType,
        ...(reasonDetail.trim() && { reasonDetail: reasonDetail.trim() }),
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (this.destroyRef.destroyed) {
            return;
          }

          this.isDeactivating.set(false);
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (deactivated) => {
          // El directorio solo trae empleados activos: una vez dado de baja, desaparece de la lista.
          this.employees.update((list) => list.filter((item) => item.id !== deactivated.id));
          if (this.selectedEmployee?.id === deactivated.id) {
            this.closeEmployeeProfile();
          }
          this.pendingDeactivation.set(null);
          this.currentPage.set(0);
          this.updateSuccessMessage = `Se dio de baja a ${deactivated.fullName}.`;
        },
        error: (error: HttpErrorResponse) => {
          this.deactivationError.set(
            error.status === 404
              ? 'El empleado ya no existe. Refresca la lista e inténtalo nuevamente.'
              : getHttpErrorMessage(
                  error,
                  'No se pudo dar de baja al empleado. Intenta nuevamente.',
                  {
                    403: FORBIDDEN_MESSAGE,
                    409: 'El empleado ya estaba dado de baja.',
                  },
                ),
          );
        },
      });
  }

  openEmployeeForm(): void {
    this.editingEmployee = null;
    this.createdEmployee = null;
    this.updateSuccessMessage = '';
    this.errorMessage = '';
    this.showEmployeeForm = true;
  }

  /**
   * Abre el formulario en modo edición con los datos del empleado;
   * el guardado usa PUT /employees/{id}.
   */
  openEditForm(employee: Employee): void {
    this.editingEmployee = employee;
    this.createdEmployee = null;
    this.updateSuccessMessage = '';
    this.errorMessage = '';
    this.selectedEmployee = null;
    this.profileError = '';
    this.showEmployeeForm = true;

    this.employeeForm.reset({
      fullName: employee.fullName,
      email: employee.email,
      phoneNumber: employee.phoneNumber ?? '',
      position: employee.position ?? '',
      department: employee.department ?? '',
      role: employee.role,
    });
  }

  closeEmployeeForm(): void {
    if (this.isSaving) {
      return;
    }

    this.showEmployeeForm = false;
    this.editingEmployee = null;
    this.resetEmployeeForm();
    this.errorMessage = '';
  }

  private resetEmployeeForm(): void {
    this.employeeForm.reset({
      fullName: '',
      email: '',
      phoneNumber: '',
      position: '',
      department: '',
      role: 'COLLABORATOR',
    });
  }

  submitEmployee(): void {
    if (this.isSaving) {
      return;
    }

    if (this.employeeForm.invalid) {
      this.employeeForm.markAllAsTouched();
      return;
    }

    const values = this.employeeForm.getRawValue();

    this.isSaving = true;
    this.errorMessage = '';

    if (this.editingEmployee) {
      const employeeId = this.editingEmployee.id;

      const employee: EmployeeUpdateRequest = {
        fullName: values.fullName,
        email: values.email.trim(),
        role: values.role,
        ...this.buildOptionalEmployeeFields(
          values.phoneNumber,
          values.position.trim(),
          values.department.trim(),
        ),
      };

      this.employeesService
        .updateEmployee(employeeId, employee)
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize(() => {
            if (this.destroyRef.destroyed) {
              return;
            }

            this.isSaving = false;
            this.changeDetectorRef.markForCheck();
          }),
        )
        .subscribe({
          next: (updatedEmployee) => {
            this.employees.update((list) =>
              list.map((item) => (item.id === updatedEmployee.id ? updatedEmployee : item)),
            );
            this.updateSuccessMessage = `Se actualizó la información de ${updatedEmployee.fullName}.`;
            this.showEmployeeForm = false;
            this.editingEmployee = null;
            this.resetEmployeeForm();
          },
          error: (error: HttpErrorResponse) => {
            this.errorMessage =
              error.status === 404
                ? 'El empleado ya no existe. Refresca la lista e inténtalo nuevamente.'
                : this.getSaveErrorMessage(error);
          },
        });

      return;
    }

    const employee: EmployeeRequest = {
      fullName: values.fullName,
      email: values.email.trim(),
      role: values.role,
      ...this.buildOptionalEmployeeFields(
        values.phoneNumber,
        values.position.trim(),
        values.department.trim(),
      ),
    };

    this.employeesService
      .createEmployee(employee)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (this.destroyRef.destroyed) {
            return;
          }

          this.isSaving = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (response) => {
          this.createdEmployee = response;
          this.recentlyCreated.add('employees', response.id);
          // El backend siempre crea empleados activos; si la respuesta no lo
          // confirma explícitamente, no debe desaparecer de la pestaña "Activos".
          this.employees.update((list) => [
            { ...response, active: response.active ?? true },
            ...list,
          ]);
          this.showEmployeeForm = false;
          this.resetEmployeeForm();
        },
        error: (error: HttpErrorResponse) => {
          this.errorMessage = this.getSaveErrorMessage(error);
        },
      });
  }

  /** El backend trata estos campos como ausentes si se envían vacíos; se omiten en vez de enviar ''. */
  private buildOptionalEmployeeFields(
    phoneNumber?: string | null,
    position?: string | null,
    department?: string | null,
  ): Pick<EmployeeRequest, 'phoneNumber' | 'position' | 'department'> {
    return {
      ...(phoneNumber && { phoneNumber }),
      ...(position && { position }),
      ...(department && { department }),
    };
  }

  /** Mensajes de error comunes al registrar y actualizar, según el ProblemDetail del backend. */
  private getSaveErrorMessage(error: HttpErrorResponse): string {
    return getHttpErrorMessage(error, 'No se pudo guardar el empleado. Intenta nuevamente.', {
      400: 'Los datos enviados no son válidos. Revisa el formulario.',
      403: FORBIDDEN_MESSAGE,
      409: 'Ya existe un empleado con ese correo electrónico.',
    });
  }

  closeCreatedEmployee(): void {
    this.createdEmployee = null;
    this.passwordCopied.set(false);
  }

  /**
   * La contraseña temporal solo se muestra una vez: copiarla con un clic evita
   * errores al transcribirla. Si el navegador no permite el portapapeles, el
   * campo sigue siendo seleccionable manualmente.
   */
  copyTemporaryPassword(password: string): void {
    navigator.clipboard
      ?.writeText(password)
      .then(() => this.passwordCopied.set(true))
      .catch(() => this.passwordCopied.set(false));
  }

  dismissUpdateSuccess(): void {
    this.updateSuccessMessage = '';
  }

  /**
   * Consulta el detalle del empleado con GET /employees/{id}: muestra primero
   * los datos del listado y los reemplaza con la respuesta del servidor.
   */
  viewEmployeeProfile(employee: Employee): void {
    if (this.isLoadingProfile) {
      return;
    }

    this.selectedEmployee = employee;
    this.profileError = '';
    this.isLoadingProfile = true;

    this.employeesService
      .getEmployeeById(employee.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (this.destroyRef.destroyed) {
            return;
          }

          this.isLoadingProfile = false;
          this.changeDetectorRef.markForCheck();
        }),
      )
      .subscribe({
        next: (detail) => {
          this.selectedEmployee = detail;
        },
        error: (error: HttpErrorResponse) => {
          this.profileError =
            error.status === 404
              ? 'No se encontró al empleado. Puede haber sido dado de baja.'
              : error.status === 403
                ? FORBIDDEN_MESSAGE
                : 'No se pudo cargar el detalle del empleado. Intenta nuevamente.';
        },
      });
  }

  closeEmployeeProfile(): void {
    this.selectedEmployee = null;
    this.profileError = '';
  }
}
