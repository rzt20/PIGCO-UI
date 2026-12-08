import { Injectable } from '@angular/core';

/**
 * Única fuente de "ahora" para fechas relativas al día actual (mínimos de calendario,
 * validadores de fecha pasada). Sustituible en pruebas por un reloj fijo y punto único
 * si en el futuro se necesita sincronizar con la hora del servidor en vez de la del navegador.
 */
@Injectable({ providedIn: 'root' })
export class Clock {
  now(): Date {
    return new Date();
  }
}
