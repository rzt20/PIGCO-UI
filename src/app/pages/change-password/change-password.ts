import { ChangeDetectorRef, Component, inject } from '@angular/core';
import type { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import type { AbstractControl, ValidationErrors } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { getHttpErrorMessage } from '@shared/http-errors';

function passwordsMatch(control: AbstractControl): ValidationErrors | null {
  const newPassword = control.get('newPassword')?.value;
  const confirmPassword = control.get('confirmPassword')?.value;

  return newPassword === confirmPassword ? null : { passwordMismatch: true };
}

@Component({
  selector: 'app-change-password',
  imports: [ReactiveFormsModule],
  templateUrl: './change-password.html',
  styleUrl: './change-password.scss',
})
export class ChangePassword {
  private readonly formBuilder = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);

  changePasswordError = '';
  isSubmitting = false;
  showCurrentPassword = false;
  showNewPassword = false;
  showConfirmPassword = false;

  passwordForm = this.formBuilder.nonNullable.group(
    {
      currentPassword: ['', [Validators.required]],
      newPassword: ['', [Validators.required, Validators.minLength(8)]],
      confirmPassword: ['', [Validators.required]],
    },
    {
      validators: passwordsMatch,
    },
  );

  get currentPasswordRequired(): boolean {
    return (
      this.passwordForm.controls.currentPassword.touched &&
      this.passwordForm.controls.currentPassword.hasError('required')
    );
  }

  get newPasswordRequired(): boolean {
    return (
      this.passwordForm.controls.newPassword.touched &&
      this.passwordForm.controls.newPassword.hasError('required')
    );
  }

  get newPasswordMinLength(): boolean {
    return (
      this.passwordForm.controls.newPassword.touched &&
      this.passwordForm.controls.newPassword.hasError('minlength')
    );
  }

  get confirmPasswordRequired(): boolean {
    return (
      this.passwordForm.controls.confirmPassword.touched &&
      this.passwordForm.controls.confirmPassword.hasError('required')
    );
  }

  get passwordsDoNotMatch(): boolean {
    return (
      this.passwordForm.controls.confirmPassword.touched &&
      this.passwordForm.hasError('passwordMismatch')
    );
  }

  toggleCurrentPassword(): void {
    this.showCurrentPassword = !this.showCurrentPassword;
  }

  toggleNewPassword(): void {
    this.showNewPassword = !this.showNewPassword;
  }

  toggleConfirmPassword(): void {
    this.showConfirmPassword = !this.showConfirmPassword;
  }

  changePassword(): void {
    this.changePasswordError = '';

    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }

    if (this.isSubmitting) {
      return;
    }

    const { currentPassword, newPassword } = this.passwordForm.getRawValue();

    this.isSubmitting = true;

    this.authService.changePassword(currentPassword, newPassword).subscribe({
      next: () => {
        void this.router.navigate(['/']);
      },
      error: (error: HttpErrorResponse) => {
        this.changePasswordError = this.getErrorMessage(error);
        this.isSubmitting = false;
        this.changeDetectorRef.markForCheck();
      },
    });
  }

  private getErrorMessage(error: HttpErrorResponse): string {
    return getHttpErrorMessage(
      error,
      'No se pudo cambiar la contraseña. Intenta nuevamente más tarde.',
      {
        400: 'La contraseña actual no es correcta o la nueva contraseña no cumple el formato requerido (mínimo 8 caracteres).',
      },
    );
  }
}
