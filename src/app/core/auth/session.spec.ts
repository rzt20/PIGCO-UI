import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '@env/environment';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';
import { loginQueryParams, safeReturnUrl, SessionExpiryWatcher } from './session';

const USER = {
  fullName: 'Ana Martínez',
  email: 'ana.martinez@pigco.com',
  role: 'COLLABORATOR',
  mustChangePassword: false,
};

describe('Sesión', () => {
  let authService: AuthService;
  let router: Router;

  /**
   * Simula una sesión iniciada que vence en `msFromNow` milisegundos. El servicio se crea
   * después, como al cargar la página: lee el usuario guardado al construirse.
   */
  const startSession = (msFromNow: number): void => {
    localStorage.setItem('pigco_user', JSON.stringify(USER));
    localStorage.setItem('pigco_token', 'token-de-prueba');
    localStorage.setItem('pigco_token_expires_at', String(Date.now() + msFromNow));
    authService = TestBed.inject(AuthService);
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  describe('AuthService', () => {
    it('al detectar un token vencido cierra la sesión y recuerda que expiró', () => {
      startSession(-1000);

      expect(authService.isAuthenticated()).toBe(false);
      expect(authService.getToken()).toBeNull();
      expect(authService.consumeSessionEndReason()).toBe('expired');
    });

    it('sin usuario guardado no hay sesión: responde false sin cerrar ni avisar', () => {
      localStorage.setItem('pigco_token', 'token-de-prueba');
      localStorage.setItem('pigco_token_expires_at', String(Date.now() - 1000));
      authService = TestBed.inject(AuthService);

      expect(authService.isAuthenticated()).toBe(false);
      expect(authService.getToken()).toBe('token-de-prueba');
      expect(authService.consumeSessionEndReason()).toBeNull();
    });

    it('entrega el motivo una sola vez', () => {
      startSession(60_000);
      authService.endSession('logout');

      expect(authService.consumeSessionEndReason()).toBe('logout');
      expect(authService.consumeSessionEndReason()).toBeNull();
    });

    it('si el servidor rechaza un token ya vencido, la causa es la expiración', () => {
      startSession(-1000);
      authService.endSession('unauthorized');

      expect(authService.consumeSessionEndReason()).toBe('expired');
    });
  });

  describe('SessionExpiryWatcher', () => {
    it('cierra la sesión justo cuando vence y vuelve al login con la página actual', () => {
      vi.useFakeTimers();
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      vi.spyOn(router, 'url', 'get').mockReturnValue('/events');
      startSession(5 * 60_000);

      const watcher = TestBed.inject(SessionExpiryWatcher);
      watcher.start();

      vi.advanceTimersByTime(5 * 60_000 - 1);
      expect(authService.getToken()).not.toBeNull();

      vi.advanceTimersByTime(1);
      expect(authService.getToken()).toBeNull();
      expect(authService.consumeSessionEndReason()).toBe('expired');
      expect(navigate).toHaveBeenCalledWith(['/login'], {
        queryParams: { returnUrl: '/events' },
      });
    });

    it('al detenerse ya no cierra la sesión', () => {
      vi.useFakeTimers();
      startSession(1000);

      const watcher = TestBed.inject(SessionExpiryWatcher);
      watcher.start();
      watcher.stop();
      vi.advanceTimersByTime(2000);

      expect(authService.getToken()).not.toBeNull();
    });
  });

  describe('Varias pestañas', () => {
    /** Lo que vería esta pestaña cuando otra escribe en `localStorage`. */
    const changeInOtherTab = (key: string, value: unknown): void => {
      if (value === null) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
      }
      window.dispatchEvent(
        new StorageEvent('storage', {
          key,
          newValue: localStorage.getItem(key),
          storageArea: localStorage,
        }),
      );
    };

    it('si se cierra sesión en otra pestaña, esta la olvida, avisa y vuelve al login', () => {
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      vi.spyOn(router, 'url', 'get').mockReturnValue('/events');
      startSession(60_000);
      TestBed.inject(SessionExpiryWatcher).start();

      localStorage.removeItem('pigco_token');
      localStorage.removeItem('pigco_token_expires_at');
      changeInOtherTab('pigco_user', null);

      expect(authService.currentUser()).toBeNull();
      expect(authService.isAuthenticated()).toBe(false);
      expect(authService.consumeSessionEndReason()).toBe('other-tab');
      expect(navigate).toHaveBeenCalledWith(['/login'], {
        queryParams: { returnUrl: '/events' },
      });
    });

    it('si otra pestaña entra con otra cuenta, no le borra esa sesión', () => {
      vi.spyOn(router, 'navigate').mockResolvedValue(true);
      startSession(60_000);
      TestBed.inject(SessionExpiryWatcher).start();
      localStorage.setItem('pigco_avatar_cache', JSON.stringify({ path: '/x', dataUrl: 'data:' }));

      localStorage.setItem('pigco_token', 'token-de-otra-cuenta');
      changeInOtherTab('pigco_user', { ...USER, email: 'otra.persona@pigco.com' });

      expect(authService.currentUser()).toBeNull();
      expect(localStorage.getItem('pigco_token')).toBe('token-de-otra-cuenta');
      expect(localStorage.getItem('pigco_user')).toContain('otra.persona@pigco.com');
      expect(localStorage.getItem('pigco_avatar_cache')).not.toBeNull();
    });

    it('si la misma cuenta cambia su nombre en otra pestaña, se actualiza sin salir', () => {
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      startSession(60_000);
      TestBed.inject(SessionExpiryWatcher).start();

      changeInOtherTab('pigco_user', { ...USER, fullName: 'Ana M. Martínez' });

      expect(authService.currentUser()?.fullName).toBe('Ana M. Martínez');
      expect(authService.consumeSessionEndReason()).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('ignora los cambios de otras claves y los datos dañados no rompen la pestaña', () => {
      startSession(60_000);

      changeInOtherTab('pigco_notifications', '[]');
      expect(authService.currentUser()?.email).toBe(USER.email);

      expect(() => changeInOtherTab('pigco_user', '{dañado')).not.toThrow();
      expect(authService.currentUser()).toBeNull();
    });
  });

  describe('authInterceptor', () => {
    it('ante un 401 cierra la sesión, explica el motivo y vuelve al login', () => {
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      vi.spyOn(router, 'url', 'get').mockReturnValue('/hr-requests');
      startSession(60_000);

      TestBed.inject(HttpClient)
        .get(`${environment.apiUrl}/hr-requests`)
        .subscribe({
          error: () => undefined,
        });
      TestBed.inject(HttpTestingController)
        .expectOne(`${environment.apiUrl}/hr-requests`)
        .flush(null, { status: 401, statusText: 'Unauthorized' });

      expect(authService.getToken()).toBeNull();
      expect(authService.consumeSessionEndReason()).toBe('unauthorized');
      expect(navigate).toHaveBeenCalledWith(['/login'], {
        queryParams: { returnUrl: '/hr-requests' },
      });
    });
  });

  describe('URL de regreso', () => {
    it('no guarda el inicio ni el login', () => {
      expect(loginQueryParams('/')).toEqual({});
      expect(loginQueryParams('/login?returnUrl=%2Fevents')).toEqual({});
      expect(loginQueryParams('/events')).toEqual({ returnUrl: '/events' });
    });

    it('solo acepta rutas internas', () => {
      expect(safeReturnUrl('/events')).toBe('/events');
      expect(safeReturnUrl('//sitio.com')).toBeNull();
      expect(safeReturnUrl('https://sitio.com')).toBeNull();
      expect(safeReturnUrl(null)).toBeNull();
    });
  });
});
