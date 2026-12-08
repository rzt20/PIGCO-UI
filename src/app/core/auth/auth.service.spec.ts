import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '@env/environment';
import { provideRouter } from '@angular/router';
import { authInterceptor } from './auth.interceptor';
import { AuthService, type AuthUser } from './auth.service';
import type { UserRole } from '@features/employees/models/employee.model';

const LOGIN_URL = `${environment.apiUrl}/auth/login`;
const EMAIL = 'marisol.garcia@pigco.com';
const FULL_NAME = 'Marisol García López';

interface LoginResponseFixture {
  token: string;
  tokenType: string;
  expiresIn: number;
  role: string;
  mustChangePassword: boolean;
  fullName?: string;
}

const loginResponse = (
  role: UserRole,
  overrides: Partial<LoginResponseFixture> = {},
): LoginResponseFixture => ({
  token: 'token-de-prueba',
  tokenType: 'Bearer',
  expiresIn: 900,
  role,
  fullName: FULL_NAME,
  mustChangePassword: false,
  ...overrides,
});

const configureTestBed = (): void => {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
};

describe('AuthService', () => {
  let authService: AuthService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    configureTestBed();
    authService = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    localStorage.clear();
    httpMock.verify();
  });

  const successfulLogin = (
    email: string,
    response: LoginResponseFixture,
  ): { user: AuthUser; body: { email: string; password: string } } => {
    let user: AuthUser | undefined;

    authService.login(email, 'Secreta123').subscribe((value) => {
      user = value;
    });

    const request = httpMock.expectOne(LOGIN_URL);
    expect(request.request.method).toBe('POST');
    request.flush(response);

    return { user: user as AuthUser, body: request.request.body };
  };

  for (const role of ['COLLABORATOR', 'HUMAN_CAPITAL'] as const) {
    it(`muestra el nombre almacenado, no el del correo, para el rol ${role}`, () => {
      const { user, body } = successfulLogin(
        `  ${EMAIL}  `,
        loginResponse(role, { fullName: FULL_NAME }),
      );

      expect(body).toEqual({ email: EMAIL, password: 'Secreta123' });
      expect(user.fullName).toBe(FULL_NAME);
      expect(user.email).toBe(EMAIL);
      expect(user.role).toBe(role);
      expect(JSON.parse(localStorage.getItem('pigco_user') ?? '{}').fullName).toBe(FULL_NAME);

      httpMock.expectNone(`${environment.apiUrl}/employees`);
      httpMock.expectNone(`${environment.apiUrl}/onboarding/checklists`);
    });
  }

  it('deriva el nombre del correo si el backend omite fullName o lo deja vacío', () => {
    for (const fullName of [undefined, '   ']) {
      const { user } = successfulLogin(EMAIL, loginResponse('COLLABORATOR', { fullName }));

      expect(user.fullName).toBe('Marisol Garcia');
    }

    expect(authService.getCurrentUser()?.fullName).toBe('Marisol Garcia');
  });

  it('conserva el nombre al recargar la aplicación', () => {
    successfulLogin(EMAIL, loginResponse('COLLABORATOR'));

    TestBed.resetTestingModule();
    configureTestBed();
    const reloadedAuthService = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);

    expect(reloadedAuthService.getCurrentUser()?.fullName).toBe(FULL_NAME);
    expect(reloadedAuthService.isAuthenticated()).toBe(true);
  });

  it('mantiene el nombre al cambiar la contraseña sin volver a buscarlo', () => {
    successfulLogin(EMAIL, loginResponse('COLLABORATOR', { mustChangePassword: true }));

    let completed = false;

    authService.changePassword('Secreta123', 'NuevaClave123').subscribe(() => {
      completed = true;
    });

    const request = httpMock.expectOne(`${environment.apiUrl}/users/me/password`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.headers.get('Authorization')).toBe('Bearer token-de-prueba');
    request.flush(null);

    expect(completed).toBe(true);
    expect(authService.getCurrentUser()).toMatchObject({
      fullName: FULL_NAME,
      mustChangePassword: false,
    });
    httpMock.expectNone(`${environment.apiUrl}/employees`);
    httpMock.expectNone(`${environment.apiUrl}/onboarding/checklists`);
  });
});

describe('AuthService · foto de perfil al recargar', () => {
  const avatarPath = '/users/1/avatar?v=42';
  const { createObjectURL } = URL;

  afterEach(() => {
    URL.createObjectURL = createObjectURL;
    localStorage.clear();
  });

  it('descarga la foto guardada con el token tras recargar, sin dependencia circular', async () => {
    localStorage.clear();
    localStorage.setItem(
      'pigco_user',
      JSON.stringify({
        fullName: FULL_NAME,
        email: EMAIL,
        role: 'COLLABORATOR',
        mustChangePassword: false,
        avatarUrl: avatarPath,
      }),
    );
    localStorage.setItem('pigco_token', 'token-de-prueba');
    localStorage.setItem('pigco_token_expires_at', String(Date.now() + 60_000));
    URL.createObjectURL = vi.fn(() => 'blob:foto-recargada');

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    const authService = TestBed.inject(AuthService);
    const httpMock = TestBed.inject(HttpTestingController);

    await Promise.resolve(); // la descarga se lanza en un microtask, fuera del constructor

    const request = httpMock.expectOne(`${environment.apiUrl}${avatarPath}`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer token-de-prueba');
    request.flush(new Blob(['png'], { type: 'image/png' }));

    expect(authService.avatarSrc()).toBe('blob:foto-recargada');
    httpMock.verify();
  });
});

describe('AuthService · respuestas tardías tras cerrar sesión', () => {
  const storedUser = {
    fullName: FULL_NAME,
    email: EMAIL,
    role: 'COLLABORATOR',
    mustChangePassword: false,
    avatarUrl: null,
  };

  const startSession = async (): Promise<{
    authService: AuthService;
    httpMock: HttpTestingController;
  }> => {
    localStorage.clear();
    localStorage.setItem('pigco_user', JSON.stringify(storedUser));
    configureTestBed();
    const authService = TestBed.inject(AuthService);
    const httpMock = TestBed.inject(HttpTestingController);
    await Promise.resolve();
    return { authService, httpMock };
  };

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('cancela la carga del perfil y no revive los datos del usuario anterior', async () => {
    const { authService, httpMock } = await startSession();
    let emitted = false;
    let completed = false;

    authService.getProfile().subscribe({
      next: () => (emitted = true),
      complete: () => (completed = true),
    });
    const request = httpMock.expectOne(`${environment.apiUrl}/users/me`);

    authService.logout();

    expect(request.cancelled).toBe(true);
    expect(emitted).toBe(false);
    expect(completed).toBe(true);
    expect(authService.currentUser()).toBeNull();
    expect(localStorage.getItem('pigco_user')).toBeNull();
    httpMock.verify();
  });

  it('cancela la subida de la foto sin mostrarla ni guardarla tras cerrar sesión', async () => {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:foto');
    const { authService, httpMock } = await startSession();

    authService.updateAvatar(new File(['png'], 'foto.png', { type: 'image/png' })).subscribe();
    const request = httpMock.expectOne(`${environment.apiUrl}/users/me/avatar`);

    authService.logout();

    expect(request.cancelled).toBe(true);
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(authService.avatarSrc()).toBeNull();
    expect(localStorage.getItem('pigco_user')).toBeNull();
    expect(localStorage.getItem('pigco_avatar_cache')).toBeNull();
    httpMock.verify();
  });

  it('no afecta las peticiones de una sesión iniciada después', async () => {
    const { authService, httpMock } = await startSession();
    authService.logout();

    authService.login(EMAIL, 'Secreta123').subscribe();
    httpMock.expectOne(LOGIN_URL).flush(loginResponse('COLLABORATOR'));

    authService.updateProfile('Nuevo Nombre').subscribe();
    httpMock.expectOne(`${environment.apiUrl}/users/me`).flush({ fullName: 'Nuevo Nombre' });

    expect(authService.currentUser()?.fullName).toBe('Nuevo Nombre');
    httpMock.verify();
  });
});

describe('AuthService · cambiar la foto de perfil', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('muestra la nueva foto al instante, sin volver a descargarla ni recargar', async () => {
    localStorage.clear();
    localStorage.setItem(
      'pigco_user',
      JSON.stringify({
        fullName: FULL_NAME,
        email: EMAIL,
        role: 'COLLABORATOR',
        mustChangePassword: false,
        avatarUrl: null,
      }),
    );
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:foto-nueva');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    configureTestBed();
    const authService = TestBed.inject(AuthService);
    const httpMock = TestBed.inject(HttpTestingController);
    await Promise.resolve();

    const file = new File(['png'], 'foto.png', { type: 'image/png' });
    authService.updateAvatar(file).subscribe();
    httpMock
      .expectOne(`${environment.apiUrl}/users/me/avatar`)
      .flush({ id: '1', avatarUrl: '/users/1/avatar?v=7' });

    expect(authService.avatarSrc()).toBe('blob:foto-nueva');
    expect(authService.currentUser()?.avatarUrl).toBe('/users/1/avatar?v=7');
    expect(authService.ownAvatarBase()).toBe('/users/1/avatar');
    httpMock.expectNone(`${environment.apiUrl}/users/1/avatar?v=7`);
    httpMock.verify();
  });

  describe('si la respuesta no trae la ruta de la foto', () => {
    const previousPath = '/users/1/avatar?v=6';
    const thumbnail = 'data:image/webp;base64,AAAA';
    const profileUrl = `${environment.apiUrl}/users/me`;

    const uploadWithoutPath = async (
      response: Partial<AuthUser>,
    ): Promise<{
      authService: AuthService;
      httpMock: HttpTestingController;
      result: { user?: AuthUser; error?: unknown };
    }> => {
      localStorage.clear();
      localStorage.setItem(
        'pigco_user',
        JSON.stringify({
          id: '1',
          fullName: FULL_NAME,
          email: EMAIL,
          role: 'COLLABORATOR',
          mustChangePassword: false,
          avatarUrl: previousPath,
        }),
      );
      localStorage.setItem(
        'pigco_avatar_cache',
        JSON.stringify({ path: previousPath, dataUrl: thumbnail }),
      );
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:foto-nueva');
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
      configureTestBed();
      const authService = TestBed.inject(AuthService);
      const httpMock = TestBed.inject(HttpTestingController);
      await Promise.resolve();

      const result: { user?: AuthUser; error?: unknown } = {};
      authService.updateAvatar(new File(['png'], 'foto.png', { type: 'image/png' })).subscribe({
        next: (user) => (result.user = user),
        error: (error: unknown) => (result.error = error),
      });
      httpMock.expectOne(`${environment.apiUrl}/users/me/avatar`).flush(response);

      return { authService, httpMock, result };
    };

    for (const response of [{ id: '1' }, { id: '1', avatarUrl: null }, { avatarUrl: '  ' }]) {
      it(`no borra la foto guardada y pide la ruta al perfil (${JSON.stringify(response)})`, async () => {
        const { authService, httpMock } = await uploadWithoutPath(response);

        expect(authService.avatarSrc()).toBe('blob:foto-nueva');
        expect(authService.currentUser()?.avatarUrl).toBe(previousPath);
        expect(localStorage.getItem('pigco_avatar_cache')).toContain(previousPath);

        httpMock.expectOne(profileUrl).flush({ avatarUrl: '/users/1/avatar?v=7' });
        httpMock.expectOne(`${environment.apiUrl}/users/1/avatar?v=7`).flush(new Blob(['png']));
        httpMock.verify();
      });
    }

    it('adopta la ruta real que entrega el perfil', async () => {
      const { authService, httpMock, result } = await uploadWithoutPath({ id: '1' });

      httpMock.expectOne(profileUrl).flush({ avatarUrl: '/users/1/avatar?v=7' });
      httpMock.expectOne(`${environment.apiUrl}/users/1/avatar?v=7`).flush(new Blob(['png']));

      expect(result.user?.avatarUrl).toBe('/users/1/avatar?v=7');
      expect(authService.currentUser()?.avatarUrl).toBe('/users/1/avatar?v=7');
      expect(authService.avatarSrc()).toBe('blob:foto-nueva');
      httpMock.verify();
    });

    it('si el perfil falla, la subida sigue siendo un éxito y se conserva la foto', async () => {
      const { authService, httpMock, result } = await uploadWithoutPath({ id: '1' });

      httpMock.expectOne(profileUrl).flush(null, { status: 500, statusText: 'Error' });

      expect(result.error).toBeUndefined();
      expect(result.user?.avatarUrl).toBe(previousPath);
      expect(authService.avatarSrc()).toBe('blob:foto-nueva');
      expect(localStorage.getItem('pigco_avatar_cache')).toContain(previousPath);
      httpMock.verify();
    });
  });
});

describe('AuthService · foto sin parpadeo al recargar', () => {
  const avatarPath = '/users/1/avatar?v=42';
  const thumbnail = 'data:image/webp;base64,AAAA';

  const restoreSession = (cachedPath: string): void => {
    localStorage.clear();
    localStorage.setItem(
      'pigco_user',
      JSON.stringify({
        fullName: FULL_NAME,
        email: EMAIL,
        role: 'COLLABORATOR',
        mustChangePassword: false,
        avatarUrl: avatarPath,
      }),
    );
    localStorage.setItem(
      'pigco_avatar_cache',
      JSON.stringify({ path: cachedPath, dataUrl: thumbnail }),
    );
    configureTestBed();
  };

  afterEach(() => localStorage.clear());

  it('muestra la miniatura guardada desde el primer instante, sin descargarla', async () => {
    restoreSession(avatarPath);
    const authService = TestBed.inject(AuthService);
    const httpMock = TestBed.inject(HttpTestingController);

    expect(authService.avatarSrc()).toBe(thumbnail);

    await Promise.resolve();
    httpMock.expectNone(`${environment.apiUrl}${avatarPath}`);
    httpMock.verify();
  });

  it('descarta la miniatura de una foto anterior y descarga la vigente', async () => {
    restoreSession('/users/1/avatar?v=viejo');
    const authService = TestBed.inject(AuthService);
    const httpMock = TestBed.inject(HttpTestingController);

    expect(authService.avatarSrc()).toBeNull();
    expect(localStorage.getItem('pigco_avatar_cache')).toBeNull();

    await Promise.resolve();
    httpMock.expectOne(`${environment.apiUrl}${avatarPath}`);
    httpMock.verify();
  });

  it('borra la miniatura al cerrar sesión', () => {
    restoreSession(avatarPath);
    const authService = TestBed.inject(AuthService);

    authService.logout();

    expect(authService.avatarSrc()).toBeNull();
    expect(localStorage.getItem('pigco_avatar_cache')).toBeNull();
  });
});
