import { HttpErrorResponse } from '@angular/common/http';

import {
  CONNECTION_ERROR_MESSAGE,
  getBackendDetail,
  getHttpErrorMessage,
  SESSION_EXPIRED_MESSAGE,
} from './http-errors';

const httpError = (status: number, body: unknown = null): HttpErrorResponse =>
  new HttpErrorResponse({ status, error: body });

describe('getHttpErrorMessage', () => {
  it('prioriza el mensaje propio de la pantalla', () => {
    expect(getHttpErrorMessage(httpError(404), 'Falló', { 404: 'No existe.' })).toBe('No existe.');
    expect(getHttpErrorMessage(httpError(401), 'Falló', { 401: 'Credenciales.' })).toBe(
      'Credenciales.',
    );
  });

  it('usa textos comunes para conexión y sesión expirada', () => {
    expect(getHttpErrorMessage(httpError(0), 'Falló')).toBe(CONNECTION_ERROR_MESSAGE);
    expect(getHttpErrorMessage(httpError(401), 'Falló')).toBe(SESSION_EXPIRED_MESSAGE);
  });

  it('usa el fallback de la acción para el resto', () => {
    expect(getHttpErrorMessage(httpError(500), 'No se pudo guardar.')).toBe('No se pudo guardar.');
  });
});

describe('getBackendDetail', () => {
  it('devuelve el detail solo si trae texto', () => {
    expect(getBackendDetail(httpError(400, { detail: 'Fecha inválida' }))).toBe('Fecha inválida');
    expect(getBackendDetail(httpError(400, { detail: '   ' }))).toBeNull();
    expect(getBackendDetail(httpError(400))).toBeNull();
  });
});
