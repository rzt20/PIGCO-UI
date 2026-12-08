import type { AbstractControl, ValidationErrors } from '@angular/forms';

/** Acepta vacío o una URL http/https. */
export function validMeetingUrl(control: AbstractControl<string>): ValidationErrors | null {
  const value = (control.value ?? '').trim();

  if (!value) {
    return null;
  }

  try {
    const url = new URL(value);

    return url.protocol === 'http:' || url.protocol === 'https:' ? null : { meetingUrl: true };
  } catch {
    return { meetingUrl: true };
  }
}

/** Valida a nivel de grupo que `endDate` sea posterior a `startDate`. */
export function endAfterStart(group: AbstractControl): ValidationErrors | null {
  const start = group.get('startDate')?.value as string | undefined;
  const end = group.get('endDate')?.value as string | undefined;

  if (!start || !end) {
    return null;
  }

  const startTime = Date.parse(start);
  const endTime = Date.parse(end);

  if (Number.isNaN(startTime) || Number.isNaN(endTime)) {
    return { invalidDate: true };
  }

  return endTime <= startTime ? { endBeforeStart: true } : null;
}
