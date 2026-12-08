import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { GoogleCalendarEvent } from '@features/google-calendar/models/google-calendar.model';

/** Detalle de solo lectura de un evento importado de Google Calendar. */
@Component({
  selector: 'app-google-event-detail-modal',
  imports: [],
  templateUrl: './google-event-detail-modal.html',
  styleUrl: './google-event-detail-modal.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoogleEventDetailModalComponent {
  readonly event = input.required<GoogleCalendarEvent>();
  readonly day = input.required<string>();
  readonly month = input.required<string>();
  readonly schedule = input.required<string>();
  readonly description = input.required<string>();

  readonly closed = output<void>();

  protected close(): void {
    this.closed.emit();
  }

  protected onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.close();
    }
  }
}
