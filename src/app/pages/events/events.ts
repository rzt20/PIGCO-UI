import { formatDate, NgClass } from '@angular/common';
import type { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '@core/auth/auth.service';
import { onRealtimeChange } from '@core/realtime/realtime.service';
import type { Employee } from '@features/employees/models/employee.model';
import { ROLE_LABELS } from '@features/employees/models/employee.model';
import { EmployeesService } from '@features/employees/services/employees.service';
import {
  EVENT_TIME_STATUS_LABELS,
  type EventPageMetadata,
  type EventRequest,
  type EventTimeStatus,
  type PigcoEvent,
} from '@features/events/models/event.model';
import { EventsService } from '@features/events/services/events.service';
import { PageHeader } from '@shared/components/page-header/page-header';
import { StatCard } from '@shared/components/stat-card/stat-card';
import { DATE_FORMAT, getInitials, LOCALE, TIME_FORMAT } from '@shared/utils';
import { interval } from 'rxjs';
import {
  buildCalendarDays,
  type CalendarDay,
  type CalendarEntry,
  type CalendarEventLike,
  chunkWeeks,
  getEventColorClass as colorClassFor,
  getEventTimeStatus,
  getGridRange,
  type GoogleCalendarEntry,
  MAX_EVENTS_PER_DAY,
  MONTH_ABBREVIATIONS,
  startOfMonth,
  summarizeMonth,
  type Summary,
  toCalendarEntries,
} from './events.calendar';
import { resolveErrorMessage } from './events.errors';
import { EventsGoogleCalendar } from './events.google';
import { notBlank } from '@shared/validators';
import { endAfterStart, validMeetingUrl } from './events.validators';

const SUMMARY_REFRESH_INTERVAL = 60_000;
const PAGE_SIZE = 10;

@Component({
  selector: 'app-events',
  imports: [NgClass, PageHeader, ReactiveFormsModule, StatCard],
  templateUrl: './events.html',
  styleUrl: './events.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [EventsGoogleCalendar],
})
export class Events {
  private readonly destroyRef = inject(DestroyRef);
  private readonly eventsService = inject(EventsService);
  private readonly employeesService = inject(EmployeesService);
  private readonly authService = inject(AuthService);
  private readonly formBuilder = inject(FormBuilder);
  protected readonly google = inject(EventsGoogleCalendar);

  protected readonly canManage = this.eventsService.canManageEvents();

  protected readonly currentTime = signal(Date.now());
  protected readonly currentMonth = signal(startOfMonth(new Date()));
  protected readonly events = signal<PigcoEvent[]>([]);
  protected readonly pageInfo = signal<EventPageMetadata | null>(null);
  protected readonly currentPage = signal(0);
  protected readonly isLoading = signal(false);
  protected readonly loadError = signal('');
  protected readonly detailError = signal('');

  protected readonly totalPages = computed(() => this.pageInfo()?.totalPages ?? 0);
  protected readonly hasPagination = computed(() => this.totalPages() > 1);
  protected readonly currentPageNumber = computed(() => this.currentPage() + 1);
  protected readonly isFirstPage = computed(() => this.currentPage() === 0);
  protected readonly isLastPage = computed(() => this.currentPage() + 1 >= this.totalPages());
  protected readonly actionError = signal('');
  protected readonly successMessage = signal('');

  protected readonly selectedEvent = signal<PigcoEvent | null>(null);
  protected readonly expandedDay = signal<string | null>(null);

  protected readonly showForm = signal(false);
  protected readonly editingEventId = signal<string | null>(null);
  protected readonly isSaving = signal(false);
  protected readonly eventToCancel = signal<PigcoEvent | null>(null);
  protected readonly isCancelling = signal(false);
  protected readonly cancelError = signal('');
  protected readonly availableEmployees = signal<Employee[]>([]);
  protected readonly selectedParticipantIds = signal<string[]>([]);
  private originalParticipantIds: string[] = [];
  protected readonly participantSearch = signal('');
  protected readonly employeesError = signal('');

  protected readonly eventForm = this.formBuilder.nonNullable.group(
    {
      title: ['', [Validators.required, notBlank]],
      description: ['', [notBlank]],
      location: [''],
      meetingUrl: ['', [Validators.maxLength(2048), validMeetingUrl]],
      startDate: ['', Validators.required],
      endDate: ['', Validators.required],
    },
    { validators: endAfterStart },
  );

  private readonly eventFormStatus = toSignal(this.eventForm.statusChanges, {
    initialValue: this.eventForm.status,
  });

  protected readonly isEventSubmitDisabled = computed(
    () => this.isSaving() || this.eventFormStatus() !== 'VALID',
  );

  protected readonly weekDayNames = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

  protected readonly monthLabel = computed(() => {
    const label = new Intl.DateTimeFormat(LOCALE, {
      month: 'long',
      year: 'numeric',
    }).format(this.currentMonth());

    return label.charAt(0).toUpperCase() + label.slice(1);
  });

  protected readonly calendarWeeks = computed(() => {
    this.currentTime();

    const entries = toCalendarEntries(this.events(), this.google.events());

    return chunkWeeks(buildCalendarDays(this.currentMonth(), entries));
  });

  protected readonly summary = computed<Summary>(() =>
    summarizeMonth(
      this.currentMonth(),
      [...this.events(), ...this.google.events()],
      this.currentTime(),
    ),
  );

  protected readonly showEmptyState = computed(
    () => !this.loadError() && this.summary().total === 0,
  );

  /** Índice de empleados por ID para resolver participantes sin búsquedas lineales. */
  protected readonly employeesById = computed(
    () =>
      new Map<string, Employee>(
        this.availableEmployees().map((employee) => [employee.id, employee]),
      ),
  );

  /** Participantes del evento seleccionado, resueltos una sola vez por cambio de evento/directorio. */
  protected readonly selectedEventParticipants = computed<Employee[]>(() => {
    const event = this.selectedEvent();
    if (!event) {
      return [];
    }

    const directory = this.employeesById();

    return (event.participantIds ?? [])
      .map((id) => directory.get(id))
      .filter((employee): employee is Employee => !!employee);
  });

  /** Evita comparaciones en la plantilla y reutiliza la resolución anterior. */
  protected readonly hasSelectedEventParticipants = computed(
    () => this.selectedEventParticipants().length > 0,
  );

  protected readonly filteredEmployees = computed(() => {
    const term = this.participantSearch().trim().toLowerCase();
    const currentEmail = this.authService.getCurrentUser()?.email.toLowerCase();

    const employees = this.availableEmployees().filter(
      (employee) => employee.email.toLowerCase() !== currentEmail,
    );

    if (!term) {
      return employees;
    }

    return employees.filter(
      (employee) =>
        employee.fullName.toLowerCase().includes(term) ||
        employee.email.toLowerCase().includes(term),
    );
  });

  constructor() {
    const connectedCallback = this.google.handleOAuthCallback(() => {
      this.successMessage.set('Google Calendar se conectó correctamente.');
      this.google.loadEvents(getGridRange(this.currentMonth()));
    });

    this.google.loadStatus();
    this.loadEvents(!connectedCallback);

    interval(SUMMARY_REFRESH_INTERVAL)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.currentTime.set(Date.now()));

    // Los eventos de Google se sincronizan por su propio canal; aquí solo se recarga PIGCO.
    onRealtimeChange('events', () => this.loadEvents(false));
  }

  protected getTimeStatus(event: PigcoEvent): EventTimeStatus {
    return getEventTimeStatus(event, this.currentTime());
  }

  protected getTimeStatusLabel(event: PigcoEvent): string {
    return EVENT_TIME_STATUS_LABELS[this.getTimeStatus(event)];
  }

  protected getStatusClasses(event: PigcoEvent): string[] {
    const classes: Record<EventTimeStatus, string[]> = {
      UPCOMING: ['badge-soft-primary'],
      ONGOING: ['badge-soft-success'],
      FINISHED: ['badge-soft-secondary'],
    };

    return classes[this.getTimeStatus(event)];
  }

  protected getEventColorClass(event: PigcoEvent): string {
    return colorClassFor(event.id);
  }

  protected getEventChipClasses(event: PigcoEvent): string[] {
    return [
      this.getEventColorClass(event),
      ...(this.getTimeStatus(event) === 'FINISHED' ? ['calendar-event-finished'] : []),
    ];
  }

  protected getFormColorClass(): string {
    const editingId = this.editingEventId();
    const event = editingId ? this.events().find((item) => item.id === editingId) : undefined;

    return event ? this.getEventColorClass(event) : 'event-color-primary';
  }

  protected getStartTime(event: CalendarEventLike): string {
    return formatDate(event.startDate, TIME_FORMAT, LOCALE);
  }

  protected getEventDay(event: CalendarEventLike): string {
    return formatDate(event.startDate, 'dd', LOCALE);
  }

  protected getEventMonth(event: CalendarEventLike): string {
    return MONTH_ABBREVIATIONS[new Date(event.startDate).getMonth()] ?? '';
  }

  protected readonly getInitials = getInitials;

  protected formatDateTime(value: string): string {
    return formatDate(value, `${DATE_FORMAT}, ${TIME_FORMAT}`, LOCALE);
  }

  protected getSchedule(event: CalendarEventLike): string {
    const sameDay =
      formatDate(event.startDate, DATE_FORMAT, LOCALE) ===
      formatDate(event.endDate, DATE_FORMAT, LOCALE);

    return sameDay
      ? `${formatDate(event.startDate, TIME_FORMAT, LOCALE)} – ${formatDate(event.endDate, TIME_FORMAT, LOCALE)} h`
      : `${this.formatDateTime(event.startDate)} – ${this.formatDateTime(event.endDate)}`;
  }

  protected getLocation(location?: string | null): string {
    return location ?? 'Sin ubicación definida';
  }

  protected getDescription(description?: string | null): string {
    return description ?? 'Sin descripción';
  }

  protected getRoleLabel(role: keyof typeof ROLE_LABELS): string {
    return ROLE_LABELS[role] ?? role;
  }

  protected getParticipants(event: PigcoEvent): Employee[] {
    const directory = this.availableEmployees();

    return (event.participantIds ?? [])
      .map((id) => directory.find((employee) => employee.id === id))
      .filter((employee): employee is Employee => !!employee);
  }

  protected hasParticipants(event: PigcoEvent): boolean {
    return (event.participantIds?.length ?? 0) > 0;
  }

  protected hasResolvedParticipants(event: PigcoEvent): boolean {
    return this.getParticipants(event).length > 0;
  }

  protected getParticipantCount(event: PigcoEvent): number {
    return event.participantIds?.length ?? 0;
  }

  protected hasHiddenEvents(day: CalendarDay): boolean {
    return this.getHiddenEventCount(day) > 0;
  }

  protected getDayEntries(day: CalendarDay): CalendarEntry[] {
    return this.expandedDay() === day.iso ? day.entries : day.entries.slice(0, MAX_EVENTS_PER_DAY);
  }

  protected getHiddenEventCount(day: CalendarDay): number {
    return this.expandedDay() === day.iso
      ? 0
      : Math.max(0, day.entries.length - MAX_EVENTS_PER_DAY);
  }

  protected isDayExpanded(day: CalendarDay): boolean {
    return this.expandedDay() === day.iso && day.entries.length > MAX_EVENTS_PER_DAY;
  }

  protected getEntryStartTime(entry: CalendarEntry): string {
    return this.getStartTime(entry.event);
  }

  protected isGoogleEntry(entry: CalendarEntry): entry is GoogleCalendarEntry {
    return entry.kind === 'google';
  }

  protected getEntryChipClasses(entry: CalendarEntry): string[] {
    return this.isGoogleEntry(entry)
      ? ['calendar-event-google']
      : this.getEventChipClasses(entry.event);
  }

  protected onEntryClick(entry: CalendarEntry): void {
    if (this.isGoogleEntry(entry)) {
      this.google.selectedEvent.set(entry.event);
      return;
    }

    this.viewEvent(entry.event);
  }

  protected toggleDay(day: CalendarDay): void {
    this.expandedDay.set(this.expandedDay() === day.iso ? null : day.iso);
  }

  protected previousMonth(): void {
    this.changeMonth(-1);
  }

  protected nextMonth(): void {
    this.changeMonth(1);
  }

  protected goToToday(): void {
    const today = startOfMonth(new Date());
    const current = this.currentMonth();

    if (today.getTime() === current.getTime()) {
      return;
    }

    this.currentMonth.set(today);
    this.currentPage.set(0);
    this.resetView();
    this.loadEvents();
  }

  private changeMonth(offset: number): void {
    const current = this.currentMonth();

    this.currentMonth.set(new Date(current.getFullYear(), current.getMonth() + offset, 1));
    this.currentPage.set(0);
    this.resetView();
    this.loadEvents();
  }

  private resetView(): void {
    this.expandedDay.set(null);
    this.selectedEvent.set(null);
    this.google.selectedEvent.set(null);
    this.detailError.set('');
  }

  protected loadEvents(loadGoogleEvents = true): void {
    const { start, end } = getGridRange(this.currentMonth());

    this.isLoading.set(true);
    this.loadError.set('');

    if (loadGoogleEvents) {
      this.google.loadEvents({ start, end });
    }

    this.eventsService
      .getEvents({
        page: this.currentPage(),
        size: PAGE_SIZE,
        startDate: start.toISOString(),
        endDate: end.toISOString(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.events.set(response.content);
          this.pageInfo.set(response.page);
          this.isLoading.set(false);
        },
        error: (error: HttpErrorResponse) => {
          this.loadError.set(this.getErrorMessage(error, 'No se pudieron cargar los eventos.'));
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
    this.resetView();
    this.loadEvents();
  }

  protected get titleError(): string {
    const control = this.eventForm.controls.title;

    return control.touched && control.invalid ? 'El título es obligatorio.' : '';
  }

  protected get descriptionError(): string {
    const control = this.eventForm.controls.description;

    return control.touched && control.invalid
      ? 'La descripción no puede contener solo espacios.'
      : '';
  }

  protected get meetingUrlError(): string {
    const control = this.eventForm.controls.meetingUrl;

    return control.touched && control.invalid
      ? 'Ingresa una URL válida que empiece con http:// o https://.'
      : '';
  }

  protected get startDateError(): string {
    const control = this.eventForm.controls.startDate;

    return control.touched && control.invalid ? 'La fecha y hora de inicio es obligatoria.' : '';
  }

  protected get endDateError(): string {
    const control = this.eventForm.controls.endDate;

    if (!control.touched) {
      return '';
    }

    if (control.invalid) {
      return 'La fecha y hora de fin es obligatoria.';
    }

    if (this.eventForm.hasError('invalidDate')) {
      return 'Las fechas ingresadas no son válidas.';
    }

    return this.eventForm.hasError('endBeforeStart')
      ? 'El fin del evento debe ser posterior al inicio.'
      : '';
  }

  protected openForm(): void {
    if (!this.canManage) {
      return;
    }

    this.successMessage.set('');
    this.actionError.set('');
    this.employeesError.set('');
    this.editingEventId.set(null);
    this.showForm.set(true);
    this.eventForm.reset();
    this.selectedParticipantIds.set([]);
    this.participantSearch.set('');
    this.loadEmployees();
  }

  protected startEdit(event: PigcoEvent): void {
    if (!this.canManage) {
      return;
    }

    this.successMessage.set('');
    this.actionError.set('');
    this.employeesError.set('');
    this.selectedEvent.set(null);
    this.editingEventId.set(event.id);
    this.showForm.set(true);
    this.eventForm.reset({
      title: event.title,
      description: event.description ?? '',
      location: event.location ?? '',
      meetingUrl: event.meetingUrl ?? '',
      startDate: this.toDateTimeLocal(event.startDate),
      endDate: this.toDateTimeLocal(event.endDate),
    });
    this.originalParticipantIds = event.participantIds ?? [];
    this.selectedParticipantIds.set(this.originalParticipantIds);
    this.participantSearch.set('');
    this.loadEmployees();
  }

  protected closeForm(): void {
    if (this.isSaving()) {
      return;
    }

    this.showForm.set(false);
    this.editingEventId.set(null);
    this.eventForm.reset();
    this.selectedParticipantIds.set([]);
    this.participantSearch.set('');
    this.actionError.set('');
    this.employeesError.set('');
  }

  protected submitEvent(): void {
    if (!this.canManage || this.isSaving()) {
      return;
    }

    if (this.eventForm.invalid) {
      this.eventForm.markAllAsTouched();
      return;
    }

    const values = this.eventForm.getRawValue();
    const description = values.description.trim();
    const location = values.location.trim();
    const meetingUrl = values.meetingUrl.trim();
    const editingId = this.editingEventId();

    const start = new Date(values.startDate);
    const end = new Date(values.endDate);

    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      this.actionError.set('Las fechas ingresadas no son válidas.');
      return;
    }

    const body: EventRequest = {
      title: values.title.trim(),
      ...this.optionalText('description', description, editingId),
      ...this.optionalText('location', location, editingId),
      ...this.optionalText('meetingUrl', meetingUrl, editingId),
      startDate: start.toISOString(),
      endDate: end.toISOString(),
      ...(this.shouldSendParticipants(editingId) && {
        participantIds: this.selectedParticipantIds(),
      }),
    };

    this.isSaving.set(true);
    this.actionError.set('');

    const request = editingId
      ? this.eventsService.updateEvent(editingId, body)
      : this.eventsService.createEvent(body);

    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (event) => {
        this.isSaving.set(false);
        this.showForm.set(false);
        this.editingEventId.set(null);
        this.eventForm.reset();
        this.selectedParticipantIds.set([]);
        this.successMessage.set(
          editingId ? 'El evento se actualizó correctamente.' : 'El evento se creó correctamente.',
        );
        this.showEventMonth(event);
        this.loadEvents();
      },
      error: (error: HttpErrorResponse) => {
        this.isSaving.set(false);
        this.actionError.set(
          this.getErrorMessage(
            error,
            editingId ? 'No se pudo actualizar el evento.' : 'No se pudo crear el evento.',
          ),
        );
      },
    });
  }

  protected onParticipantSearch(event: Event): void {
    this.participantSearch.set((event.target as HTMLInputElement).value);
  }

  protected isParticipantSelected(employeeId: string): boolean {
    return this.selectedParticipantIds().includes(employeeId);
  }

  protected toggleParticipant(employeeId: string, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    const selected = this.selectedParticipantIds();

    if (checked) {
      if (!selected.includes(employeeId)) {
        this.selectedParticipantIds.set([...selected, employeeId]);
      }

      return;
    }

    this.selectedParticipantIds.set(selected.filter((item) => item !== employeeId));
  }

  private loadEmployees(): void {
    this.employeesService
      .getEmployees()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) =>
          this.availableEmployees.set(page.content.filter((employee) => employee.active !== false)),
        error: (error: HttpErrorResponse) => {
          this.availableEmployees.set([]);
          this.employeesError.set(
            this.getErrorMessage(error, 'No se pudo cargar el directorio de empleados.'),
          );
        },
      });
  }

  private toDateTimeLocal(value: string): string {
    return formatDate(value, "yyyy-MM-dd'T'HH:mm", LOCALE);
  }

  private showEventMonth(event: PigcoEvent): void {
    const target = startOfMonth(new Date(event.startDate));
    const current = this.currentMonth();

    if (target.getTime() !== current.getTime()) {
      this.currentMonth.set(target);
      this.resetView();
    }
  }

  protected viewEvent(event: PigcoEvent): void {
    this.detailError.set('');

    if (this.canManage && this.availableEmployees().length === 0) {
      this.loadEmployees();
    }

    this.eventsService
      .getEventById(event.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail) => this.selectedEvent.set(detail),
        error: (error: HttpErrorResponse) =>
          this.detailError.set(this.getErrorMessage(error, 'No se pudo cargar el evento.')),
      });
  }

  protected closeDetail(): void {
    this.selectedEvent.set(null);
    this.detailError.set('');
  }

  protected disconnectGoogleCalendar(): void {
    this.google.disconnect(() =>
      this.successMessage.set('Google Calendar se desconectó correctamente.'),
    );
  }

  protected closeGoogleEventDetail(): void {
    this.google.selectedEvent.set(null);
  }

  // ---------- Cancelación ----------

  protected cancelEvent(event: PigcoEvent): void {
    if (!this.canManage) {
      return;
    }

    this.cancelError.set('');
    this.eventToCancel.set(event);
  }

  protected closeCancelConfirmation(): void {
    if (this.isCancelling()) {
      return;
    }

    this.eventToCancel.set(null);
    this.cancelError.set('');
  }

  protected confirmCancelEvent(): void {
    const event = this.eventToCancel();

    if (!event || !this.canManage || this.isCancelling()) {
      return;
    }

    this.isCancelling.set(true);
    this.cancelError.set('');

    this.eventsService
      .cancelEvent(event.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.isCancelling.set(false);
          this.eventToCancel.set(null);
          this.selectedEvent.set(null);
          this.successMessage.set(`La reunión "${event.title}" se canceló correctamente.`);
          this.loadEvents();
        },
        error: (error: HttpErrorResponse) => {
          this.isCancelling.set(false);
          this.cancelError.set(this.getErrorMessage(error, 'No se pudo cancelar el evento.'));
        },
      });
  }

  private optionalText(
    field: 'description' | 'location' | 'meetingUrl',
    value: string,
    editingId: string | null,
  ): Partial<Pick<EventRequest, 'description' | 'location' | 'meetingUrl'>> {
    if (value) {
      return { [field]: value };
    }

    return editingId ? { [field]: null } : {};
  }

  private shouldSendParticipants(editingId: string | null): boolean {
    if (!editingId) {
      return true;
    }

    const selected = this.selectedParticipantIds();
    const original = this.originalParticipantIds;

    return selected.length !== original.length || selected.some((id) => !original.includes(id));
  }

  private getErrorMessage(error: HttpErrorResponse, fallback: string): string {
    return resolveErrorMessage(error, fallback, {
      400: 'Los datos o las fechas no son válidos. Revisa el formulario.',
      403: 'El servidor rechazó la operación (acceso denegado).',
      404: 'El evento ya no existe o no se encontró.',
    });
  }
}
