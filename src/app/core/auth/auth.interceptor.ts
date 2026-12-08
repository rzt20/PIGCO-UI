import { inject } from '@angular/core';
import { type HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';
import { loginQueryParams } from './session';
import { environment } from '@env/environment';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const token = authService.getToken();

  if (
    !token ||
    !request.url.startsWith(environment.apiUrl) ||
    request.url.endsWith('/auth/login')
  ) {
    return next(request);
  }

  const authenticatedRequest = request.clone({
    setHeaders: {
      Authorization: `Bearer ${token}`,
    },
  });

  return next(authenticatedRequest).pipe(
    catchError((error: HttpErrorResponse) => {
      // Varias peticiones pueden fallar a la vez: solo la primera cierra la sesión.
      if (error.status === 401 && authService.getToken() !== null) {
        authService.endSession('unauthorized');
        void router.navigate(['/login'], { queryParams: loginQueryParams(router.url) });
      }

      return throwError(() => error);
    }),
  );
};
