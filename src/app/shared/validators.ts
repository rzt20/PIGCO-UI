import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Correo con dominio y extensión (nombre@empresa.com). `Validators.email` acepta "ana@pigco". */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Rechaza textos compuestos solo por espacios (los vacíos los cubre `Validators.required`). */
export function notBlank(control: AbstractControl<string>): ValidationErrors | null {
  const value = control.value ?? '';

  return value.length > 0 && value.trim().length === 0 ? { required: true } : null;
}

/** Rechaza valores con espacios al inicio o al final. */
export function noEdgeWhitespace(control: AbstractControl<string>): ValidationErrors | null {
  const value = control.value ?? '';

  return value.length > 0 && value !== value.trim() ? { edgeWhitespace: true } : null;
}

/** Convierte una fecha a `yyyy-MM-dd` local, el mismo formato que usa `<input type="date">`. */
export function toIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Rechaza fechas (`yyyy-MM-dd`) anteriores a `getToday()`. Los vacíos los cubre `Validators.required`.
 * Recibe la fecha de hoy como función en vez de leerla directamente, para poder sustituirla por
 * un reloj fijo en pruebas deterministas (ver `Clock`) en lugar de depender de `new Date()`.
 */
export function notInPast(getToday: () => string): ValidatorFn {
  return (control: AbstractControl<string>): ValidationErrors | null => {
    const value = control.value ?? '';

    return value && value < getToday() ? { pastDate: true } : null;
  };
}

/**
 * Valida a nivel de grupo que `endDate` no sea anterior a `startDate` (ambas `yyyy-MM-dd`).
 * A diferencia de `endAfterStart` de eventos, acepta que las dos fechas sean el mismo día.
 */
export function endNotBeforeStart(group: AbstractControl): ValidationErrors | null {
  const start = group.get('startDate')?.value as string | undefined;
  const end = group.get('endDate')?.value as string | undefined;

  if (!start || !end) {
    return null;
  }

  return end < start ? { endBeforeStart: true } : null;
}
