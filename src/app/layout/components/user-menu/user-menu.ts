import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { AuthService } from '@core/auth/auth.service';
import { onRealtimeChange } from '@core/realtime/realtime.service';
import { ROLE_LABELS } from '@features/employees/models/employee.model';
import { getInitials } from '@shared/utils';

/**
 * Menú del usuario autenticado (esquina superior derecha): identidad de la sesión,
 * acceso a "Editar perfil" y cierre de sesión. La foto la descarga y comparte
 * `AuthService`, así que se actualiza aquí en cuanto se cambia en el perfil.
 */
@Component({
  selector: 'app-user-menu',
  imports: [RouterLink],
  templateUrl: './user-menu.html',
  styleUrl: './user-menu.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'close(true)',
  },
})
export class UserMenu {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly toggleButton = viewChild<ElementRef<HTMLButtonElement>>('toggleButton');

  protected readonly user = this.authService.currentUser;
  protected readonly avatarSrc = this.authService.avatarSrc;
  protected readonly open = signal(false);

  protected readonly initials = computed(() => getInitials(this.user()?.fullName));
  protected readonly toggleLabel = computed(
    () => `Menú de usuario: ${this.user()?.fullName ?? ''}`,
  );
  protected readonly roleLabel = computed(() => {
    const user = this.user();
    return user ? (ROLE_LABELS[user.role] ?? user.role) : '';
  });

  constructor() {
    // El perfil cambió en otra sesión (p. ej. otro navegador): se trae el nombre y la foto
    // vigentes. Capital Humano recibe avisos de todos; solo actúa sobre los suyos.
    onRealtimeChange('profile', (event) => {
      const ownId = this.user()?.id;
      if (!ownId || !event.resourceId || event.resourceId === ownId) {
        this.authService.getProfile().subscribe({ error: () => undefined });
      }
    });
  }

  protected toggle(): void {
    this.open.update((value) => !value);
  }

  protected close(restoreFocus = false): void {
    if (!this.open()) {
      return;
    }

    this.open.set(false);

    if (restoreFocus) {
      this.toggleButton()?.nativeElement.focus();
    }
  }

  protected onDocumentClick(event: MouseEvent): void {
    if (!this.elementRef.nativeElement.contains(event.target as Node)) {
      this.close();
    }
  }

  protected logout(): void {
    this.open.set(false);
    this.authService.endSession('logout');
    this.router.navigate(['/login']);
  }
}
