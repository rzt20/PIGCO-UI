import type { HttpErrorResponse } from '@angular/common/http';

/** Mismo texto en toda la aplicación para los errores que no dependen de la pantalla. */
export const CONNECTION_ERROR_MESSAGE =
  'No se pudo conectar con el servidor. Verifica tu conexión.';
export const SESSION_EXPIRED_MESSAGE = 'Tu sesión expiró. Inicia sesión de nuevo.';

/** Mensajes propios de una pantalla por código HTTP (p. ej. `{ 404: 'El evento ya no existe.' }`). */
export type HttpErrorMessages = Partial<Record<number, string>>;

/**
 * Traduce un error HTTP a un mensaje para el usuario:
 * 1. El mensaje propio de la pantalla para ese código, si lo hay.
 * 2. Sin conexión (0) o sesión expirada (401): textos comunes.
 * 3. El `fallback` de la acción ("No se pudo guardar el empleado...").
 */
export function getHttpErrorMessage(
  error: HttpErrorResponse,
  fallback: string,
  messages: HttpErrorMessages = {},
): string {
  const ownMessage = messages[error.status];

  if (ownMessage) {
    return ownMessage;
  }

  switch (error.status) {
    case 0:
      return CONNECTION_ERROR_MESSAGE;
    case 401:
      return SESSION_EXPIRED_MESSAGE;
    default:
      return fallback;
  }
}

/** `detail` de un ProblemDetail del backend, si viene con texto. */
export function getBackendDetail(error: HttpErrorResponse): string | null {
  const detail = (error.error as { detail?: unknown } | null)?.detail;

  return typeof detail === 'string' && detail.trim() ? detail : null;
}
