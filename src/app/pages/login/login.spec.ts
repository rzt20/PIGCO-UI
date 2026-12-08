import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { NEVER, of, throwError, type Observable } from 'rxjs';
import { vi } from 'vitest';

import { AuthService, type AuthUser, type SessionEndReason } from '@core/auth/auth.service';
import { Login } from './login';

describe('Login', () => {
  let component: Login;
  let fixture: ComponentFixture<Login>;
  let element: HTMLElement;
  let loginResult: () => Observable<AuthUser>;
  let sessionEndReason: SessionEndReason | null;
  let returnUrl: string | null;
  const loginSpy = vi.fn((email: string, password: string) => {
    void email;
    void password;
    return loginResult();
  });

  beforeEach(async () => {
    loginSpy.mockClear();
    loginResult = () => NEVER;
    sessionEndReason = null;
    returnUrl = null;

    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { login: loginSpy, consumeSessionEndReason: () => sessionEndReason },
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              get queryParamMap() {
                return convertToParamMap(returnUrl ? { returnUrl } : {});
              },
            },
          },
        },
      ],
    }).compileComponents();

    await render();
  });

  /** Crea el login (de nuevo) con el motivo de cierre y la URL de regreso actuales. */
  const render = async (): Promise<void> => {
    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  };

  const input = (selector: string): HTMLInputElement =>
    element.querySelector<HTMLInputElement>(selector) as HTMLInputElement;

  const typeInto = (selector: string, value: string): void => {
    input(selector).value = value;
    input(selector).dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  const blur = (selector: string): void => {
    input(selector).dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  };

  const submit = async (): Promise<void> => {
    element.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const fillValid = (): void => {
    typeInto('#email', 'ana.martinez@pigco.com');
    typeInto('#password', 'Secreta123');
  };

  it('no muestra errores en los campos intactos', () => {
    expect(component.emailErrorMessage()).toBe('');
    expect(component.passwordErrorMessage()).toBe('');
    expect(element.querySelector('.is-invalid')).toBeNull();
  });

  it('no interrumpe con errores mientras se escribe por primera vez', () => {
    typeInto('#email', 'ana.mar');
    typeInto('#password', 'cor');

    expect(component.emailErrorMessage()).toBe('');
    expect(component.passwordErrorMessage()).toBe('');
  });

  it('muestra el error al salir del campo, ligado al input para lectores de pantalla', () => {
    typeInto('#email', 'correo-invalido');
    blur('#email');

    expect(component.emailErrorMessage()).toBe(
      'Revisa el formato del correo (ejemplo: nombre@empresa.com).',
    );
    expect(input('#email').classList).toContain('is-invalid');
    expect(input('#email').getAttribute('aria-invalid')).toBe('true');
    expect(input('#email').getAttribute('aria-describedby')).toBe('email-error');
    expect(element.querySelector('#email-error')?.textContent).toContain('Revisa el formato');
  });

  it('exige un dominio con extensión en el correo', () => {
    typeInto('#email', 'ana@pigco');
    blur('#email');

    expect(component.emailErrorMessage()).not.toBe('');
  });

  it('no avisa del largo de la contraseña al salir del campo, solo al enviar', async () => {
    typeInto('#email', 'ana.martinez@pigco.com');
    typeInto('#password', 'corta');
    blur('#password');

    expect(component.passwordErrorMessage()).toBe('');
    expect(input('#password').classList).not.toContain('is-invalid');

    await submit();

    expect(component.passwordErrorMessage()).toBe(
      'La contraseña debe tener al menos 8 caracteres.',
    );
    expect(document.activeElement).toBe(input('#password'));
    expect(loginSpy).not.toHaveBeenCalled();
  });

  it('tras enviar, quita el error de la contraseña en cuanto el valor es válido', async () => {
    typeInto('#email', 'ana.martinez@pigco.com');
    typeInto('#password', 'corta');
    await submit();

    typeInto('#password', 'cortaYa123');

    expect(component.passwordErrorMessage()).toBe('');
  });

  it('elimina los espacios al inicio y al final del correo', () => {
    typeInto('#email', '  ana.martinez@pigco.com  ');
    blur('#email');

    expect(component.loginForm.controls.email.value).toBe('ana.martinez@pigco.com');
    expect(component.emailErrorMessage()).toBe('');
  });

  it('al enviar vacío muestra todos los errores, enfoca el primero y no llama al servidor', async () => {
    await submit();

    expect(component.emailErrorMessage()).toBe('Ingresa tu correo electrónico.');
    expect(component.passwordErrorMessage()).toBe('Ingresa tu contraseña.');
    expect(document.activeElement).toBe(input('#email'));
    expect(loginSpy).not.toHaveBeenCalled();
  });

  it('muestra el estado de carga y evita envíos dobles', async () => {
    fillValid();
    await submit();
    await submit();

    const button = element.querySelector<HTMLButtonElement>('button[type="submit"]');

    expect(loginSpy).toHaveBeenCalledTimes(1);
    expect(button?.disabled).toBe(true);
    expect(button?.textContent).toContain('Iniciando sesión...');
  });

  it('con credenciales incorrectas conserva el correo, limpia la contraseña y la enfoca', async () => {
    loginResult = () => throwError(() => new HttpErrorResponse({ status: 401 }));
    fillValid();
    await submit();

    expect(component.loginError()).toBe('El correo electrónico o la contraseña son incorrectos.');
    expect(component.loginForm.controls.email.value).toBe('ana.martinez@pigco.com');
    expect(input('#password').value).toBe('');
    expect(document.activeElement).toBe(input('#password'));
    expect(component.passwordErrorMessage()).toBe('');
  });

  it('distingue un problema de conexión de unas credenciales incorrectas', async () => {
    loginResult = () => throwError(() => new HttpErrorResponse({ status: 0 }));
    fillValid();
    await submit();

    expect(component.loginError()).toContain('No se pudo conectar con el servidor');
    expect(input('#password').value).toBe('Secreta123');
  });

  it('oculta el error del servidor en cuanto el usuario corrige sus datos', async () => {
    loginResult = () => throwError(() => new HttpErrorResponse({ status: 401 }));
    fillValid();
    await submit();

    typeInto('#password', 'OtraClave123');

    expect(component.loginError()).toBe('');
  });

  it('envía el correo sin espacios y navega al inicio', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    loginResult = () =>
      of({
        fullName: 'Ana',
        email: 'ana.martinez@pigco.com',
        role: 'COLLABORATOR',
        mustChangePassword: false,
      });

    typeInto('#email', ' ana.martinez@pigco.com ');
    typeInto('#password', 'Secreta123');
    await submit();

    expect(loginSpy).toHaveBeenCalledWith('ana.martinez@pigco.com', 'Secreta123');
    expect(navigate).toHaveBeenCalledWith(['/']);
  });

  describe('aviso de sesión cerrada', () => {
    it('explica que la sesión expiró', async () => {
      sessionEndReason = 'expired';
      await render();

      const notice = element.querySelector('.alert-warning[role="status"]');

      expect(notice?.textContent).toContain('Tu sesión expiró');
      expect(notice?.textContent).toContain('se cierra automáticamente');
    });

    it('explica que el servidor ya no reconoce la sesión', async () => {
      sessionEndReason = 'unauthorized';
      await render();

      expect(element.textContent).toContain('Tu sesión ya no es válida');
    });

    it('confirma el cierre de sesión hecho por el usuario', async () => {
      sessionEndReason = 'logout';
      await render();

      expect(element.querySelector('.alert-success')?.textContent).toContain('Cerraste sesión');
    });

    it('no muestra aviso si no hubo una sesión anterior', () => {
      expect(element.querySelector('[role="status"].alert')).toBeNull();
    });

    it('oculta el aviso si aparece un error de inicio de sesión', async () => {
      sessionEndReason = 'expired';
      loginResult = () => throwError(() => new HttpErrorResponse({ status: 401 }));
      await render();

      fillValid();
      await submit();

      expect(element.textContent).not.toContain('Tu sesión expiró');
      expect(element.textContent).toContain(
        'El correo electrónico o la contraseña son incorrectos.',
      );
    });
  });

  describe('regreso a la página anterior', () => {
    const successfulLogin = (): Observable<AuthUser> =>
      of({
        fullName: 'Ana',
        email: 'ana.martinez@pigco.com',
        role: 'COLLABORATOR',
        mustChangePassword: false,
      });

    it('vuelve a la página donde estaba cuando expiró la sesión', async () => {
      const navigateByUrl = vi
        .spyOn(TestBed.inject(Router), 'navigateByUrl')
        .mockResolvedValue(true);
      returnUrl = '/hr-requests';
      loginResult = successfulLogin;
      await render();

      fillValid();
      await submit();

      expect(navigateByUrl).toHaveBeenCalledWith('/hr-requests');
    });

    it('ignora direcciones externas en returnUrl', async () => {
      const router = TestBed.inject(Router);
      const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      returnUrl = '//sitio-malicioso.com';
      loginResult = successfulLogin;
      await render();

      fillValid();
      await submit();

      expect(navigateByUrl).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith(['/']);
    });
  });
});
