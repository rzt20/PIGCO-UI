import type { HttpErrorResponse } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import type {
  GoogleCalendarEvent,
  GoogleCalendarStatus,
} from '@features/google-calendar/models/google-calendar.model';
import { GoogleCalendarService } from '@features/google-calendar/services/google-calendar.service';
import type { Observable } from 'rxjs';
import { resolveErrorMessage } from './events.errors';

const GOOGLE_EVENTS_UNAVAILABLE =
  'No se pudieron cargar los eventos de Google Calendar. Los eventos de PIGCO siguen disponibles.';

@Injectable()
export class EventsGoogleCalendar {
  private readonly destroyRef = inject(DestroyRef);
  private readonly service = inject(GoogleCalendarService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly status = signal<GoogleCalendarStatus>({ connected: false });
  readonly error = signal('');
  readonly isBusy = signal(false);
  readonly events = signal<GoogleCalendarEvent[]>([]);
  readonly eventsError = signal('');
  readonly selectedEvent = signal<GoogleCalendarEvent | null>(null);

  readonly statusLabel = computed(() => {
    const status = this.status();

    return status.connected
      ? `Google Calendar: ${status.googleEmail ?? 'conectado'}`
      : 'Google Calendar: no conectado';
  });

  readonly badgeClass = computed(() =>
    this.status().connected ? 'badge-soft-success' : 'badge-soft-secondary',
  );

  loadEvents(range: { start: Date; end: Date }): void {
    this.eventsError.set('');

    this.service
      .getEvents(range.start.toISOString(), range.end.toISOString())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.events.set(response.error ? [] : response.events);
          this.eventsError.set(response.error ? GOOGLE_EVENTS_UNAVAILABLE : '');
        },
        error: () => {
          this.events.set([]);
          this.eventsError.set(GOOGLE_EVENTS_UNAVAILABLE);
        },
      });
  }

  loadStatus(): void {
    this.service
      .getStatus()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (status) => this.status.set(status),
        error: (error: HttpErrorResponse) => {
          this.status.set({ connected: false });
          this.error.set(
            this.errorMessage(error, 'No se pudo consultar el estado de Google Calendar.'),
          );
        },
      });
  }

  connect(): void {
    if (this.isBusy()) {
      return;
    }

    this.runAction(
      this.service.getAuthorizationUrl(),
      'No se pudo iniciar la conexión con Google Calendar.',
      (response) => this.service.redirectToGoogle(response.authorizationUrl),
    );
  }

  disconnect(onDisconnected: () => void): void {
    if (!this.status().connected || this.isBusy()) {
      return;
    }

    this.runAction(this.service.disconnect(), 'No se pudo desconectar Google Calendar.', () => {
      this.status.set({ connected: false });
      this.events.set([]);
      this.selectedEvent.set(null);
      this.eventsError.set('');
      onDisconnected();
    });
  }

  handleOAuthCallback(onConnected: () => void): boolean {
    const outcome = this.route.snapshot.queryParamMap.get('googleCalendar');

    if (outcome !== 'connected' && outcome !== 'error') {
      return false;
    }

    this.error.set('');

    if (outcome === 'connected') {
      onConnected();
    } else {
      this.error.set(
        'No se pudo conectar Google Calendar. Revisa los permisos e inténtalo de nuevo.',
      );
    }

    void this.router.navigate(['/events'], { replaceUrl: true, queryParams: {} });

    return outcome === 'connected';
  }

  private runAction<T>(
    request: Observable<T>,
    errorFallback: string,
    onSuccess: (result: T) => void,
  ): void {
    this.isBusy.set(true);
    this.error.set('');

    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.isBusy.set(false);
        onSuccess(result);
      },
      error: (error: HttpErrorResponse) => {
        this.isBusy.set(false);
        this.error.set(this.errorMessage(error, errorFallback));
      },
    });
  }

  private errorMessage(error: HttpErrorResponse, fallback: string): string {
    return resolveErrorMessage(error, fallback, {
      400: 'La solicitud a Google Calendar no es válida.',
      403: 'No tienes permisos para administrar esta conexión.',
    });
  }
}
