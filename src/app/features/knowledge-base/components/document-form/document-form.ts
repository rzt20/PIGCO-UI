import { Component, inject, input, output, viewChild } from '@angular/core';
import type { ElementRef } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type {
  DocumentFileType,
  DocumentUpload,
} from '@features/knowledge-base/models/knowledge-base.model';
import { notBlank } from '@shared/validators';

/** Alineado con `DocumentService.MAX_FILE_SIZE_BYTES` y `spring.servlet.multipart.max-file-size`. */
const MAX_FILE_SIZE_MB = 10;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const MAX_FILE_SIZE_LABEL = `${MAX_FILE_SIZE_MB} MB`;
const ALLOWED_FILE_TYPES_LABEL = 'PDF, DOCX, XLSX y PPTX';

@Component({
  selector: 'app-document-form',
  imports: [ReactiveFormsModule],
  templateUrl: './document-form.html',
  styleUrl: './document-form.scss',
})
export class DocumentForm {
  /** Única fuente de los formatos permitidos: alimenta el `accept` y la validación. */
  private static readonly allowedExtensions = ['pdf', 'docx', 'xlsx', 'pptx'];

  private readonly formBuilder = inject(FormBuilder);
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  /** Mientras el padre esté subiendo, el formulario queda inmóvil. */
  readonly isSubmitting = input(false);

  /** Mensaje HTTP calculado por el padre; el hijo solo lo muestra. */
  readonly uploadError = input('');

  readonly acceptedFileExtensions = DocumentForm.allowedExtensions
    .map((extension) => `.${extension}`)
    .join(',');

  readonly documentSubmitted = output<DocumentUpload>();

  protected readonly maxFileSizeLabel = MAX_FILE_SIZE_LABEL;
  protected readonly allowedFileTypesLabel = ALLOWED_FILE_TYPES_LABEL;

  /** El archivo se guarda aparte porque no pertenece al formulario reactivo. */
  selectedFile: File | null = null;
  fileError = '';

  readonly documentForm = this.formBuilder.nonNullable.group({
    title: ['', [Validators.required, notBlank, Validators.maxLength(150)]],
    description: ['', [Validators.maxLength(500)]],
    category: ['', [Validators.maxLength(100)]],
  });

  /** Método (no `computed`): el estado del FormControl no es una señal y no se re-evaluaría. */
  titleInvalid(): boolean {
    const title = this.documentForm.controls.title;

    return title.touched && title.invalid;
  }

  /** Valida que el archivo no esté vacío, su tamaño y su extensión antes de aceptarlo. */
  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    this.selectedFile = null;
    this.fileError = '';

    if (!file) {
      return;
    }

    // Mismo orden que el backend: vacío → tamaño → extensión.
    if (file.size === 0) {
      this.fileError = 'El archivo no puede estar vacío.';
      input.value = '';
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      this.fileError = `El archivo no puede superar los ${MAX_FILE_SIZE_LABEL}.`;
      input.value = '';
      return;
    }

    if (!this.getFileType(file)) {
      this.fileError = `Formato no permitido. Selecciona ${ALLOWED_FILE_TYPES_LABEL}.`;
      input.value = '';
      return;
    }

    this.selectedFile = file;
  }

  formatFileSize(bytes: number): string {
    if (bytes <= 0) {
      return '0 B';
    }

    const units = ['B', 'KB', 'MB', 'GB'];
    const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);

    return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
  }

  getFileType(file: File): DocumentFileType | null {
    const extension = file.name.split('.').pop()?.toLowerCase();

    const fileTypes: Record<string, DocumentFileType> = {
      pdf: 'PDF',
      docx: 'DOCX',
      xlsx: 'XLSX',
      pptx: 'PPTX',
    };

    return extension ? (fileTypes[extension] ?? null) : null;
  }

  /** El envío requiere datos válidos, un archivo y ninguna petición en curso. */
  isSubmitDisabled(): boolean {
    return this.documentForm.invalid || !this.selectedFile || this.isSubmitting();
  }

  onSubmit(): void {
    const file = this.selectedFile;

    if (this.isSubmitDisabled() || !file) {
      this.documentForm.markAllAsTouched();
      return;
    }

    const { title, description, category } = this.documentForm.getRawValue();

    this.documentSubmitted.emit({
      title: title.trim(),
      file,
      description: description.trim() || undefined,
      category: category.trim() || undefined,
    });
  }

  clearForm(): void {
    this.documentForm.reset();
    this.selectedFile = null;
    this.fileError = '';

    const input = this.fileInput()?.nativeElement;

    if (input) {
      input.value = '';
    }
  }
}
