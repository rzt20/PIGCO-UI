import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';

import { AuthService } from '@core/auth/auth.service';
import { ROLE_LABELS } from '@features/employees/models/employee.model';
import { PageHeader } from '@shared/components/page-header/page-header';
import { getInitials } from '@shared/utils';

const MAX_AVATAR_SIZE_MB = 5;
const MAX_AVATAR_SIZE_BYTES = MAX_AVATAR_SIZE_MB * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_NAME_LENGTH = 150;

type FeedbackTone = 'success' | 'danger';

interface Feedback {
  message: string;
  alertClass: string;
  icon: string;
  role: 'status' | 'alert';
}

const FEEDBACK_STYLES: Record<FeedbackTone, Omit<Feedback, 'message'>> = {
  success: { alertClass: 'alert-success', icon: 'bi-check-circle-fill', role: 'status' },
  danger: { alertClass: 'alert-danger', icon: 'bi-exclamation-circle-fill', role: 'alert' },
};

/**
 * "Editar perfil" del usuario autenticado (se abre desde el menú del avatar).
 * Permite cambiar el nombre y la foto; el correo y el rol los administra Capital Humano.
 * La foto vive en `AuthService`, así que al guardarla se actualiza en toda la app.
 */
@Component({
  selector: 'app-profile',
  imports: [ReactiveFormsModule, PageHeader],
  templateUrl: './profile.html',
  styleUrl: './profile.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Profile {
  private readonly authService = inject(AuthService);

  protected readonly maxSizeMb = MAX_AVATAR_SIZE_MB;
  protected readonly maxNameLength = MAX_NAME_LENGTH;
  protected readonly user = this.authService.currentUser;
  protected readonly initials = computed(() => getInitials(this.user()?.fullName));
  protected readonly roleLabel = computed(() => {
    const user = this.user();
    return user ? (ROLE_LABELS[user.role] ?? user.role) : '';
  });

  // Foto
  protected readonly selectedFile = signal<File | null>(null);
  protected readonly previewUrl = signal<string | null>(null);
  protected readonly isSavingPhoto = signal(false);
  protected readonly isDragging = signal(false);
  protected readonly confirmingRemoval = signal(false);

  // Nombre
  protected readonly isEditingName = signal(false);
  protected readonly isSavingName = signal(false);
  protected readonly nameControl = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.maxLength(MAX_NAME_LENGTH)],
  });
  private readonly nameDraft = toSignal(this.nameControl.valueChanges, { initialValue: '' });
  /** Solo se guarda un nombre no vacío y distinto del actual. */
  protected readonly canSaveName = computed(() => {
    const draft = this.nameDraft().trim();
    return draft.length > 0 && draft !== this.user()?.fullName && !this.isSavingName();
  });

  protected readonly feedback = signal<Feedback | null>(null);

  /** La vista previa tiene prioridad sobre la foto guardada. */
  protected readonly displayedAvatar = computed(
    () => this.previewUrl() ?? this.authService.avatarSrc(),
  );
  protected readonly avatarAlt = computed(() => `Foto de perfil de ${this.user()?.fullName ?? ''}`);
  /** "Quitar foto" solo aplica a una foto ya guardada y sin otra selección pendiente. */
  protected readonly canRemoveAvatar = computed(
    () => !!this.user()?.avatarUrl && !this.selectedFile(),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clearPreview());

    // Refresca la sesión (p. ej. si la foto se cambió desde otro dispositivo).
    // Es silencioso: si falla, se siguen mostrando los datos guardados.
    this.authService.getProfile().subscribe({ error: () => undefined });
  }

  // -------------------------------------------------------------------------
  // Nombre
  // -------------------------------------------------------------------------

  protected startEditingName(): void {
    this.nameControl.reset(this.user()?.fullName ?? '');
    this.nameControl.enable();
    this.feedback.set(null);
    this.isEditingName.set(true);
  }

  protected cancelEditingName(): void {
    this.isEditingName.set(false);
  }

  protected saveName(): void {
    if (!this.canSaveName()) {
      return;
    }

    this.isSavingName.set(true);
    this.nameControl.disable();
    this.feedback.set(null);

    this.authService
      .updateProfile(this.nameControl.getRawValue())
      .pipe(
        finalize(() => {
          this.isSavingName.set(false);
          this.nameControl.enable();
        }),
      )
      .subscribe({
        next: () => {
          this.isEditingName.set(false);
          this.notify('success', 'Tu nombre se actualizó correctamente.');
        },
        error: () => this.notify('danger', 'No se pudo actualizar tu nombre. Intenta nuevamente.'),
      });
  }

  // -------------------------------------------------------------------------
  // Foto
  // -------------------------------------------------------------------------

  protected onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = ''; // permite volver a elegir el mismo archivo
    this.selectFile(file);
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (!this.isSavingPhoto()) {
      this.isDragging.set(true);
    }
  }

  protected onDragLeave(event: DragEvent): void {
    // `dragleave` también salta al pasar sobre un hijo: solo cuenta si sale de la zona.
    const zone = event.currentTarget as HTMLElement;
    if (!zone.contains(event.relatedTarget as Node | null)) {
      this.isDragging.set(false);
    }
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDragging.set(false);
    if (!this.isSavingPhoto()) {
      this.selectFile(event.dataTransfer?.files?.[0] ?? null);
    }
  }

  protected cancelSelection(): void {
    this.clearPreview();
    this.selectedFile.set(null);
  }

  protected saveAvatar(): void {
    const file = this.selectedFile();
    if (!file || this.isSavingPhoto()) {
      return;
    }

    this.isSavingPhoto.set(true);
    this.feedback.set(null);

    this.authService
      .updateAvatar(file)
      .pipe(finalize(() => this.isSavingPhoto.set(false)))
      .subscribe({
        next: () => {
          this.cancelSelection();
          this.notify('success', 'Tu foto de perfil se actualizó correctamente.');
        },
        error: () =>
          this.notify('danger', 'No se pudo actualizar la foto de perfil. Intenta nuevamente.'),
      });
  }

  protected removeAvatar(): void {
    if (this.isSavingPhoto()) {
      return;
    }

    this.isSavingPhoto.set(true);
    this.feedback.set(null);

    this.authService
      .deleteAvatar()
      .pipe(
        finalize(() => {
          this.isSavingPhoto.set(false);
          this.confirmingRemoval.set(false);
        }),
      )
      .subscribe({
        next: () => this.notify('success', 'Se quitó tu foto de perfil.'),
        error: () => this.notify('danger', 'No se pudo quitar la foto. Intenta nuevamente.'),
      });
  }

  protected dismissFeedback(): void {
    this.feedback.set(null);
  }

  protected formatSize(bytes: number): string {
    return bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  private selectFile(file: File | null): void {
    if (!file) {
      return;
    }

    const error = this.validate(file);
    if (error) {
      this.notify('danger', error);
      return;
    }

    this.feedback.set(null);
    this.confirmingRemoval.set(false);
    this.clearPreview();
    this.previewUrl.set(URL.createObjectURL(file));
    this.selectedFile.set(file);
  }

  private validate(file: File): string | null {
    if (!ALLOWED_TYPES.has(file.type)) {
      return 'Selecciona una imagen válida en formato JPG, PNG o WebP.';
    }
    if (file.size === 0) {
      return 'El archivo seleccionado está vacío.';
    }
    if (file.size > MAX_AVATAR_SIZE_BYTES) {
      return `La imagen no debe superar los ${MAX_AVATAR_SIZE_MB} MB.`;
    }
    return null;
  }

  private notify(tone: FeedbackTone, message: string): void {
    this.feedback.set({ message, ...FEEDBACK_STYLES[tone] });
  }

  private clearPreview(): void {
    const url = this.previewUrl();
    if (url) {
      URL.revokeObjectURL(url);
      this.previewUrl.set(null);
    }
  }
}
