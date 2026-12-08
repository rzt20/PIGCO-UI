import type { HttpErrorResponse } from '@angular/common/http';
import {
  CONNECTION_ERROR_MESSAGE,
  getBackendDetail,
  type HttpErrorMessages,
  SESSION_EXPIRED_MESSAGE,
} from '@shared/http-errors';

/**
 * Variante de Eventos de `getHttpErrorMessage`: aprovecha el `detail` del backend.
 * En 400 se prefiere el `detail` (explica qué fecha o campo falló); en el resto de
 * estados no mapeados se anexa al fallback.
 */
export function resolveErrorMessage(
  error: HttpErrorResponse,
  fallback: string,
  messages: HttpErrorMessages,
): string {
  const detail = getBackendDetail(error);

  switch (error.status) {
    case 400:
      return detail ?? messages[400] ?? fallback;
    case 401:
      return SESSION_EXPIRED_MESSAGE;
    case 0:
      return CONNECTION_ERROR_MESSAGE;
    default:
      return messages[error.status] ?? (detail ? `${fallback} ${detail}` : fallback);
  }
}
