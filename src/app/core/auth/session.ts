import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { type Params, Router } from '@angular/router';
import type { Subscription } from 'rxjs';

import { AuthService } from './auth.service';

/** `setTimeout` no admite esperas mayores a ~24.8 días (2^31 - 1 ms). */
const MAX_TIMEOUT_MS = 2_147_483_647;

/**
 * Parámetros para volver a la página donde estaba el usuario después de iniciar
 * sesión. No se guarda el inicio ni el propio login.
 */
export function loginQueryParams(returnUrl: string | null | undefined): Params {
  return returnUrl && returnUrl !== '/' && !returnUrl.startsWith('/login') ? { returnUrl } : {};
}

/**
 * Solo se aceptan rutas internas ("/eventos"), nunca URLs externas ("//sitio.com",
 * "https://..."), para que el parámetro no pueda usarse para redirigir fuera de PIGCO.
 */
export function safeReturnUrl(returnUrl: string | null | undefined): string | null {
  return returnUrl?.startsWith('/') && !returnUrl.startsWith('//') ? returnUrl : null;
}

/**
 * Cierra la sesión en el momento exacto en que vence el token, aunque el usuario no
 * navegue ni haga peticiones (así no sigue llenando un formulario que fallará al
 * guardarlo). Los navegadores retrasan los temporizadores en pestañas en segundo
 * plano, por eso también se revisa al volver a la pestaña.
 */
@Injectable({ providedIn: 'root' })
export class SessionExpiryWatcher {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  private timer: ReturnType<typeof setTimeout> | null = null;
  private otherTabSubscription: Subscription | null = null;

  private readonly onVisibilityChange = (): void => {
    if (this.document.visibilityState === 'visible') {
      this.check();
    }
  };

  start(): void {
    this.stop();

    // Si se cerró la sesión en otra pestaña, esta deja de mostrar la aplicación de
    // inmediato (sin esperar a que el usuario navegue o falle una petición).
    this.otherTabSubscription = this.authService.sessionEndedInOtherTab.subscribe(() => {
      this.stop();
      void this.router.navigate(['/login'], { queryParams: loginQueryParams(this.router.url) });
    });

    const expiresAt = this.authService.getExpiresAt();

    if (expiresAt === null) {
      return;
    }

    const delay = Math.min(Math.max(expiresAt - Date.now(), 0), MAX_TIMEOUT_MS);

    this.timer = setTimeout(() => this.check(), delay);
    this.document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  stop(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    this.otherTabSubscription?.unsubscribe();
    this.otherTabSubscription = null;
    this.document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private check(): void {
    const expiresAt = this.authService.getExpiresAt();

    if (expiresAt === null) {
      this.stop();
      return;
    }

    if (Date.now() < expiresAt) {
      // Aún vigente (p. ej. la espera se recortó a MAX_TIMEOUT_MS): se vuelve a programar.
      this.start();
      return;
    }

    this.stop();
    this.authService.endSession('expired');
    void this.router.navigate(['/login'], { queryParams: loginQueryParams(this.router.url) });
  }
}
