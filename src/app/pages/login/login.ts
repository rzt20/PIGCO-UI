import type { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, type ElementRef, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService, type SessionEndReason } from '@core/auth/auth.service';
import { safeReturnUrl } from '@core/auth/session';
import { getHttpErrorMessage, type HttpErrorMessages } from '@shared/http-errors';
import { EMAIL_PATTERN } from '@shared/validators';
import { finalize } from 'rxjs';

/** Longitud mínima definida en el contrato de la API (`LoginRequest.password.minLength`). */
const PASSWORD_MIN_LENGTH = 8;

type LoginField = 'email' | 'password';

const CREDENTIALS_ERROR = 'El correo electrónico o la contraseña son incorrectos.';

interface SessionNotice {
  tone: 'warning' | 'success';
  icon: string;
  title: string;
  text: string;
}

/** Explicación que ve el usuario en el login según cómo terminó su sesión anterior. */
const SESSION_NOTICES: Record<SessionEndReason, SessionNotice> = {
  expired: {
    tone: 'warning',
    icon: 'bi-clock-history',
    title: 'Tu sesión expiró',
    text: 'Por seguridad, la sesión se cierra automáticamente después de un tiempo. Inicia sesión de nuevo para continuar.',
  },
  unauthorized: {
    tone: 'warning',
    icon: 'bi-shield-exclamation',
    title: 'Tu sesión ya no es válida',
    text: 'El servidor dejó de reconocer tu acceso (por ejemplo, si cambiaron tus permisos). Inicia sesión de nuevo para continuar.',
  },
  logout: {
    tone: 'success',
    icon: 'bi-check-circle',
    title: 'Cerraste sesión',
    text: 'Tu sesión se cerró correctamente.',
  },
  'other-tab': {
    tone: 'warning',
    icon: 'bi-window-stack',
    title: 'Tu sesión se cerró en otra pestaña',
    text: 'Se cerró la sesión desde otra pestaña o ventana de PIGCO. Inicia sesión de nuevo para continuar.',
  },
};

/** En el login, 400 y 401 significan credenciales incorrectas (no "sesión expirada"). */
const LOGIN_ERROR_MESSAGES: HttpErrorMessages = {
  400: CREDENTIALS_ERROR,
  401: CREDENTIALS_ERROR,
  403: 'Tu cuenta no tiene acceso a la plataforma. Contacta a Capital Humano (CCHH).',
  429: 'Demasiados intentos. Espera unos minutos antes de volver a intentarlo.',
};

/**
 * Validación del inicio de sesión ("premiar pronto, castigar tarde"):
 * - Nada se marca mientras se escribe por primera vez.
 * - El correo se revisa al salir del campo; la contraseña, solo al intentar enviar.
 * - Una vez que un campo mostró un error, se revalida en cada tecla para que el
 *   mensaje desaparezca en cuanto el valor sea correcto.
 */
@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private readonly formBuilder = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly emailInput = viewChild<ElementRef<HTMLInputElement>>('emailInput');
  private readonly passwordInput = viewChild<ElementRef<HTMLInputElement>>('passwordInput');

  showPassword = false;

  readonly loginForm = this.formBuilder.nonNullable.group({
    email: ['', [Validators.required, Validators.pattern(EMAIL_PATTERN)]],
    password: ['', [Validators.required, Validators.minLength(PASSWORD_MIN_LENGTH)]],
  });

  readonly isSubmitting = signal(false);
  readonly loginError = signal('');

  /** Por qué terminó la sesión anterior (se lee una sola vez al abrir el login). */
  private readonly sessionEndReason = this.authService.consumeSessionEndReason();

  /** Se oculta si aparece un error de inicio de sesión, para no mostrar dos avisos. */
  readonly sessionNotice = computed(() =>
    this.sessionEndReason && !this.loginError() ? SESSION_NOTICES[this.sessionEndReason] : null,
  );
  readonly capsLockOn = signal(false);

  /** Campos que ya deben mostrar su error (se salió de ellos o se intentó enviar). */
  private readonly revealed = signal<Record<LoginField, boolean>>({
    email: false,
    password: false,
  });

  private readonly emailValue = toSignal(this.loginForm.controls.email.valueChanges, {
    initialValue: this.loginForm.controls.email.value,
  });
  private readonly passwordValue = toSignal(this.loginForm.controls.password.valueChanges, {
    initialValue: this.loginForm.controls.password.value,
  });

  readonly emailErrorMessage = computed(() => {
    const value = this.emailValue().trim();

    if (!this.revealed().email) {
      return '';
    }

    if (!value) {
      return 'Ingresa tu correo electrónico.';
    }

    return EMAIL_PATTERN.test(value)
      ? ''
      : 'Revisa el formato del correo (ejemplo: nombre@empresa.com).';
  });

  readonly passwordErrorMessage = computed(() => {
    const value = this.passwordValue();

    if (!this.revealed().password) {
      return '';
    }

    if (!value) {
      return 'Ingresa tu contraseña.';
    }

    return value.length < PASSWORD_MIN_LENGTH
      ? `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`
      : '';
  });

  constructor() {
    // El mensaje del servidor ya no aplica en cuanto el usuario corrige sus datos.
    this.loginForm.valueChanges.subscribe(() => this.loginError.set(''));
  }

  onEmailBlur(): void {
    // Los espacios al copiar y pegar un correo son un error frecuente e invisible.
    const control = this.loginForm.controls.email;
    const trimmed = control.value.trim();

    if (trimmed !== control.value) {
      control.setValue(trimmed);
    }

    this.reveal('email');
  }

  /**
   * La contraseña no se valida al salir del campo: sus reglas (obligatoria, mínimo de
   * caracteres) solo se muestran cuando el usuario intenta iniciar sesión.
   */
  onPasswordBlur(): void {
    this.capsLockOn.set(false);
  }

  /** Aviso de Bloq Mayús: la causa más común de "contraseña incorrecta" sin razón aparente. */
  onPasswordKey(event: KeyboardEvent): void {
    this.capsLockOn.set(event.getModifierState?.('CapsLock') ?? false);
  }

  togglePassword(): void {
    this.showPassword = !this.showPassword;
  }

  login(): void {
    if (this.isSubmitting()) {
      return;
    }

    this.loginError.set('');
    this.revealed.set({ email: true, password: true });
    this.onEmailBlur();

    if (this.loginForm.invalid) {
      this.focusFirstInvalidField();
      return;
    }

    const { email, password } = this.loginForm.getRawValue();

    this.isSubmitting.set(true);

    this.authService
      .login(email, password)
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: (user) => {
          if (user.mustChangePassword) {
            void this.router.navigate(['/change-password']);
            return;
          }

          // Si la sesión se cerró (o se abrió un enlace), se vuelve a esa página.
          const returnUrl = safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'));

          if (returnUrl) {
            void this.router.navigateByUrl(returnUrl);
          } else {
            void this.router.navigate(['/']);
          }
        },
        error: (error: HttpErrorResponse) => {
          this.loginError.set(this.getLoginErrorMessage(error));

          if (this.isCredentialsError(error)) {
            // Se conserva el correo y se limpia la contraseña para reintentar de inmediato.
            this.loginForm.controls.password.reset('', { emitEvent: false });
            this.revealed.update((state) => ({ ...state, password: false }));
            this.passwordInput()?.nativeElement.focus();
          }
        },
      });
  }

  private reveal(field: LoginField): void {
    this.revealed.update((state) => (state[field] ? state : { ...state, [field]: true }));
  }

  private focusFirstInvalidField(): void {
    const target = this.loginForm.controls.email.invalid ? this.emailInput() : this.passwordInput();

    target?.nativeElement.focus();
  }

  private isCredentialsError(error: HttpErrorResponse): boolean {
    return error.status === 400 || error.status === 401;
  }

  /** Mensajes distintos según la causa: no todo fallo significa "credenciales incorrectas". */
  private getLoginErrorMessage(error: HttpErrorResponse): string {
    return getHttpErrorMessage(
      error,
      'No pudimos iniciar sesión en este momento. Inténtalo más tarde.',
      LOGIN_ERROR_MESSAGES,
    );
  }
}
