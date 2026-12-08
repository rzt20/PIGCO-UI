import { inject } from '@angular/core';
import { Router } from '@angular/router';
import type { CanActivateFn } from '@angular/router';
import { AuthService } from './auth.service';
import { loginQueryParams } from './session';

export const authGuard: CanActivateFn = (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (!authService.isAuthenticated()) {
    // Tras iniciar sesión, el usuario vuelve a la página que intentaba abrir.
    return router.createUrlTree(['/login'], { queryParams: loginQueryParams(state.url) });
  }

  if (authService.getCurrentUser()?.mustChangePassword) {
    return router.createUrlTree(['/change-password']);
  }

  return true;
};

export const changePasswordGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const user = authService.getCurrentUser();

  if (!authService.isAuthenticated()) {
    return router.createUrlTree(['/login']);
  }

  if (!user?.mustChangePassword) {
    return router.createUrlTree(['/']);
  }

  return true;
};

/**
 * Bloquea las rutas cuya entrada en `app.routes.ts` declara `data.roles`.
 * Debe reflejar el RBAC del backend: sin el rol requerido, el backend
 * respondería 403, así que se redirige a Inicio en lugar de mostrar el error.
 */
export const roleGuard: CanActivateFn = (route) => {
  const allowedRoles = route.data['roles'];

  if (!Array.isArray(allowedRoles) || allowedRoles.length === 0) {
    return true;
  }

  const authService = inject(AuthService);
  const router = inject(Router);
  const role = authService.getCurrentUser()?.role;

  return role && allowedRoles.includes(role) ? true : router.createUrlTree(['/']);
};
