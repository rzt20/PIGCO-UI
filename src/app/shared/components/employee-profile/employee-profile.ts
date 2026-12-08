import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';

import { AuthService, avatarBase } from '@core/auth/auth.service';
import { ProtectedImages } from '@shared/services/protected-images';
import { getInitials } from '@shared/utils';

@Component({
  selector: 'app-employee-profile',
  templateUrl: './employee-profile.html',
  styleUrl: './employee-profile.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeProfile {
  private readonly protectedImages = inject(ProtectedImages);
  private readonly authService = inject(AuthService);

  readonly fullName = input.required<string>();
  readonly position = input.required<string>();
  /** Ruta de la foto en el backend (protegida con token) o una URL local `blob:`/`data:`. */
  readonly photoUrl = input<string | null | undefined>(null);
  readonly size = input<'sm' | 'md' | 'lg'>('md');

  readonly initials = computed(() => getInitials(this.fullName()));
  /** Foto lista para `<img>`; mientras carga o si falla se muestran las iniciales. */
  readonly resolvedPhotoUrl = signal<string | null>(null);

  readonly avatarClasses = computed(() => `employee-avatar employee-avatar-${this.size()}`);

  /** El nombre escala con el avatar: en tarjetas (sm/md) no debe dominar el contenido. */
  readonly nameClasses = computed(
    () => `employee-profile-name employee-profile-name-${this.size()} text-truncate`,
  );

  constructor() {
    // `onCleanup` corre al cambiar la foto y al destruir el componente: suelta la foto
    // anterior (el servicio cancela la descarga o libera el blob si era el último).
    effect((onCleanup) => {
      const photoUrl = this.photoUrl();
      this.resolvedPhotoUrl.set(null);

      if (!photoUrl) {
        return;
      }

      // Si es la foto del usuario autenticado se usa la de la sesión: así, al cambiarla,
      // se ve al instante en todas las listas aunque traigan la ruta anterior.
      const ownAvatarBase = this.authService.ownAvatarBase();
      if (ownAvatarBase && avatarBase(photoUrl) === ownAvatarBase) {
        this.resolvedPhotoUrl.set(this.authService.avatarSrc());
        return;
      }

      if (/^(blob:|data:)/.test(photoUrl)) {
        this.resolvedPhotoUrl.set(photoUrl);
        return;
      }

      // Compartida: si la misma foto ya está en pantalla (lista + detalle), no se
      // descarga otra vez. El servicio libera el blob cuando nadie más la muestra.
      const request = this.protectedImages.load(photoUrl).subscribe({
        next: (src) => this.resolvedPhotoUrl.set(src),
        error: () => this.resolvedPhotoUrl.set(null),
      });

      onCleanup(() => request.unsubscribe());
    });
  }
}
