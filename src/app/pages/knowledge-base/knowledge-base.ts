import { formatDate, NgClass } from '@angular/common';
import type { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  Renderer2,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import { AuthService } from '@core/auth/auth.service';
import { onRealtimeChange } from '@core/realtime/realtime.service';
import { DocumentForm } from '@features/knowledge-base/components/document-form/document-form';
import type {
  DocumentFilters,
  DocumentPageMetadata,
  DocumentUpload,
  KnowledgeBaseDocument,
} from '@features/knowledge-base/models/knowledge-base.model';
import { KnowledgeBaseService } from '@features/knowledge-base/services/knowledge-base.service';
import { EmptyState } from '@shared/components/empty-state/empty-state';
import { LoadingState } from '@shared/components/loading-state/loading-state';
import { PageHeader } from '@shared/components/page-header/page-header';
import { StatCard } from '@shared/components/stat-card/stat-card';
import { RecentlyCreated } from '@shared/services/recently-created';
import {
  DATE_FORMAT,
  LOCALE,
  isAppleDevice,
  orderNewestFirst,
  pluralize,
  sortByOldest,
  type Tone,
} from '@shared/utils';
import { getHttpErrorMessage, type HttpErrorMessages } from '@shared/http-errors';
import type { Subscription } from 'rxjs';

const PAGE_SIZE = 9;

/** Mensajes propios de esta pantalla; conexión y sesión usan los textos comunes. */
const ERROR_MESSAGES: HttpErrorMessages = {
  403: 'No tienes permiso para realizar esta operación.',
  404: 'El documento ya no existe o no se encontró.',
};

type DocumentSortOption = 'recent' | 'oldest' | 'title-asc';

/** Color por tipo de archivo (rojo PDF, azul Word, verde Excel...), para distinguirlos de un vistazo. */
const FILE_TYPE_TONES: Record<string, Tone> = {
  PDF: 'danger',
  DOC: 'info',
  DOCX: 'info',
  XLS: 'success',
  XLSX: 'success',
  PPT: 'warning',
  PPTX: 'warning',
};

@Component({
  selector: 'app-knowledge-base',
  imports: [DocumentForm, EmptyState, LoadingState, NgClass, PageHeader, StatCard],
  templateUrl: './knowledge-base.html',
  styleUrl: './knowledge-base.scss',
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown)': 'onGlobalKeydown($event)',
    // El menú usa `position: fixed` calculada una sola vez al abrirlo: si la página
    // se desplaza sin que el usuario cierre el menú, se cierra para no dejarlo
    // visualmente desacoplado del botón que lo abrió.
    '(window:scroll)': 'closeActionsMenu()',
  },
})
export class KnowledgeBase {
  private readonly knowledgeBaseService = inject(KnowledgeBaseService);
  private readonly recentlyCreated = inject(RecentlyCreated);
  private readonly authService = inject(AuthService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroyRef = inject(DestroyRef);
  private readonly renderer = inject(Renderer2);

  private readonly pageSize = PAGE_SIZE;
  private readonly currentUser = this.authService.getCurrentUser();
  private objectUrl: string | null = null;
  private previewSubscription: Subscription | null = null;
  private previewRequestId = 0;
  private previewDocumentId: string | null = null;

  /** Referencia al campo de búsqueda, para enfocarlo con el atajo ⌘K / Ctrl+K. */
  private readonly searchInputRef = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  // ---------- Estado de la consulta ----------

  readonly documents = signal<KnowledgeBaseDocument[]>([]);
  readonly pageInfo = signal<DocumentPageMetadata | null>(null);
  readonly currentPage = signal(0);
  readonly isLoading = signal(false);
  readonly loadError = signal('');

  /** Total del repositorio: se conserva mientras se busca o se filtra. */
  readonly totalDocuments = signal(0);

  // ---------- Estado de las acciones ----------

  readonly actionError = signal('');
  /** Error de subida: se muestra dentro del modal, no detrás del backdrop. */
  readonly uploadError = signal('');
  readonly successMessage = signal('');
  readonly isUploading = signal(false);
  readonly downloadingId = signal<string | null>(null);
  readonly isPreviewLoading = signal(false);
  readonly isDeleting = signal(false);

  // ---------- Modales ----------

  readonly showDocumentForm = signal(false);
  readonly documentToDelete = signal<KnowledgeBaseDocument | null>(null);
  readonly selectedDocument = signal<KnowledgeBaseDocument | null>(null);
  readonly documentUrl = signal<SafeResourceUrl | null>(null);

  // ---------- Filtros y orden ----------

  readonly searchTerm = signal('');
  readonly categoryFilter = signal('');
  readonly sortOption = signal<DocumentSortOption>('recent');
  /** Modificador del atajo de búsqueda a mostrar en el `<kbd>`: "⌘" en Mac, "Ctrl" en el resto. */
  readonly shortcutModifierLabel = isAppleDevice() ? '⌘' : 'Ctrl';

  /**
   * Categorías vistas hasta ahora en cargas sin filtro, para poblar el selector.
   * El backend no expone un catálogo de categorías; se acumulan las de cada
   * página sin filtrar que se haya visitado (ver `categoryCount` para el
   * conteo de la página actual, que es un dato distinto).
   */
  readonly knownCategories = signal<string[]>([]);

  // ---------- Menú de acciones ----------

  readonly activeActionsDocument = signal<KnowledgeBaseDocument | null>(null);
  /** Punto de anclaje (borde del botón que abrió el menú); el ancho real se mide en el effect. */
  readonly actionsMenuAnchor = signal<{ top: number; bottom: number; right: number } | null>(null);
  /** Referencia al `<div>` del menú (solo existe en el DOM mientras está abierto). */
  private readonly actionsMenuElement = viewChild<ElementRef<HTMLElement>>('actionsMenu');

  // ---------- Valores derivados ----------

  readonly canManageAll = computed(() => {
    const role = this.currentUser?.role;

    return role === 'HUMAN_CAPITAL';
  });
  readonly totalElements = computed(() => this.pageInfo()?.totalElements ?? 0);
  readonly totalPages = computed(() => this.pageInfo()?.totalPages ?? 0);
  readonly categoryCount = computed(
    () =>
      new Set(
        this.documents()
          .map((document) => document.category?.trim())
          .filter((category): category is string => Boolean(category)),
      ).size,
  );
  /** Mensaje mostrado dentro del modal de vista previa cuando falla la descarga de un PDF. */
  readonly previewErrorMessage = computed(
    () => this.actionError() || 'No se pudo cargar la vista previa del documento.',
  );
  readonly authorCount = computed(
    () => new Set(this.documents().map((document) => this.getAuthor(document))).size,
  );
  readonly resultsCountLabel = computed(() =>
    pluralize(this.totalElements(), 'resultado', 'resultados'),
  );
  /**
   * `categoryCount`/`authorCount` solo cuentan la página actual (ver su comentario);
   * se aclara aquí para no dar a entender que describen el total de `resultsCountLabel`.
   */
  readonly resultsBreakdownLabel = computed(
    () =>
      ` · ${pluralize(this.categoryCount(), 'categoría', 'categorías')} y ` +
      `${pluralize(this.authorCount(), 'autor', 'autores')} en esta página`,
  );
  readonly hasActiveFilters = computed(
    () => Boolean(this.searchTerm().trim()) || Boolean(this.categoryFilter().trim()),
  );
  readonly hasPagination = computed(() => this.totalPages() > 1);
  readonly currentPageNumber = computed(() => this.currentPage() + 1);
  readonly isFirstPage = computed(() => this.currentPage() === 0);
  readonly isLastPage = computed(() => {
    const totalPages = this.totalPages();

    return totalPages === 0 || this.currentPage() + 1 >= totalPages;
  });
  /** Último documento subido en esta pantalla (se garantiza visible en la primera página). */
  private readonly lastUploaded = signal<KnowledgeBaseDocument | null>(null);

  /**
   * Documentos a mostrar. El backend todavía no pagina por fecha ni ordena por
   * criterios distintos, así que el selector "Ordenar" solo reordena la página
   * actual; un documento recién subido podría caer en otra página: mientras no
   * haya filtros ni un orden explícito, se agrega al inicio de la primera para
   * que el usuario lo vea.
   */
  readonly displayedDocuments = computed(() => {
    const documents = this.documents();
    const uploaded = this.lastUploaded();
    const showUploaded =
      !!uploaded &&
      this.currentPage() === 0 &&
      !this.hasActiveFilters() &&
      !documents.some((document) => document.id === uploaded.id);
    const list = showUploaded ? [uploaded, ...documents] : documents;

    switch (this.sortOption()) {
      case 'oldest':
        return sortByOldest(list);
      case 'title-asc':
        return [...list].sort((first, second) => first.title.localeCompare(second.title, LOCALE));
      default:
        return orderNewestFirst(list, this.recentlyCreated.ids('documents'));
    }
  });

  readonly hasDocuments = computed(() => this.displayedDocuments().length > 0);
  readonly showPagination = computed(
    () => !this.isLoading() && !this.loadError() && this.hasPagination(),
  );

  constructor() {
    // Si el usuario sale de la vista con la vista previa abierta, closeDocument()
    // no se ejecuta: se cancela la petición y se libera aquí el Blob retenido.
    this.destroyRef.onDestroy(() => {
      this.previewSubscription?.unsubscribe();
      this.previewSubscription = null;

      if (this.objectUrl) {
        URL.revokeObjectURL(this.objectUrl);
        this.objectUrl = null;
      }
    });

    this.loadDocuments();

    onRealtimeChange('knowledge-base', () => this.loadDocuments());

    // El menú se posiciona con Renderer2 (no con un binding [style] en la
    // plantilla) porque la regla de lint del proyecto prohíbe estilos inline.
    // El ancho y el alto se miden del propio elemento ya renderizado (en vez de
    // asumir unos fijos en TS) para no duplicarlos con knowledge-base.scss y
    // para seguir funcionando si el usuario hace zoom (rem) o el contenido del
    // menú cambia de tamaño (p. ej. "Eliminar" solo aparece para ciertos roles).
    // Al ser `position: fixed`, si se abriera siempre hacia abajo un menú cerca
    // del borde inferior de la ventana quedaría cortado sin forma de hacer
    // scroll; por eso se abre hacia arriba cuando no hay espacio debajo.
    effect(() => {
      const element = this.actionsMenuElement()?.nativeElement;
      const anchor = this.actionsMenuAnchor();

      if (element && anchor) {
        const width = element.offsetWidth;
        const height = element.offsetHeight;
        const left = Math.min(Math.max(8, anchor.right - width), window.innerWidth - width - 8);
        const fitsBelow = anchor.bottom + height <= window.innerHeight - 8;
        const top = fitsBelow ? anchor.bottom : Math.max(8, anchor.top - height);

        this.renderer.setStyle(element, 'top', `${top}px`);
        this.renderer.setStyle(element, 'left', `${left}px`);
      }
    });
  }

  // ---------- Consulta ----------

  loadDocuments(): void {
    this.isLoading.set(true);
    this.loadError.set('');

    // El total general solo se lee de la respuesta sin filtros.
    const isFiltered = this.hasActiveFilters();

    this.knowledgeBaseService
      .getDocuments(this.buildFilters())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.documents.set(page.content);
          this.pageInfo.set(page.page);

          if (!isFiltered) {
            this.totalDocuments.set(page.page.totalElements);
            this.updateKnownCategories(page.content);
          }

          this.isLoading.set(false);
        },
        error: (error: HttpErrorResponse) => {
          this.isLoading.set(false);
          this.loadError.set(this.getErrorMessage(error, 'No se pudieron cargar los documentos.'));
        },
      });
  }

  /** Parámetros de `GET /knowledge-base/documents` a partir del estado actual. */
  private buildFilters(): DocumentFilters {
    return {
      page: this.currentPage(),
      size: this.pageSize,
      search: this.searchTerm().trim() || undefined,
      category: this.categoryFilter().trim() || undefined,
    };
  }

  /** Acumula, sin duplicar, las categorías vistas en páginas sin filtro. */
  private updateKnownCategories(documents: KnowledgeBaseDocument[]): void {
    const incoming = documents
      .map((document) => document.category?.trim())
      .filter((category): category is string => Boolean(category));

    if (incoming.length === 0) {
      return;
    }

    this.knownCategories.update((categories) =>
      Array.from(new Set([...categories, ...incoming])).sort((first, second) =>
        first.localeCompare(second, LOCALE),
      ),
    );
  }

  onSearch(value: string): void {
    this.searchTerm.set(value);
    this.currentPage.set(0);
    this.loadDocuments();
  }

  onCategoryFilterChange(category: string): void {
    this.categoryFilter.set(category);
    this.currentPage.set(0);
    this.loadDocuments();
  }

  onSortChange(value: string): void {
    this.sortOption.set(value as DocumentSortOption);
  }

  clearFilters(): void {
    this.searchTerm.set('');
    this.categoryFilter.set('');
    this.currentPage.set(0);
    this.loadDocuments();
  }

  /** Enfoca la búsqueda con el atajo ⌘K (Mac) / Ctrl+K (Windows/Linux). */
  protected onGlobalKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.closeActionsMenu(true);
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      const input = this.searchInputRef()?.nativeElement;

      input?.focus();
      input?.select();
    }
  }

  previousPage(): void {
    this.goToPage(this.currentPage() - 1);
  }

  nextPage(): void {
    this.goToPage(this.currentPage() + 1);
  }

  private goToPage(page: number): void {
    if (page < 0 || page >= this.totalPages()) {
      return;
    }

    this.currentPage.set(page);
    this.loadDocuments();
  }

  // ---------- Permisos ----------

  /** Capital Humano (CCHH) gestiona todo; el resto, solo sus documentos. */
  canDelete(document: KnowledgeBaseDocument): boolean {
    return this.canManageAll() || this.isOwner(document);
  }

  private isOwner(document: KnowledgeBaseDocument): boolean {
    const email = this.currentUser?.email?.toLowerCase();
    const authorEmail = document.createdBy?.email?.toLowerCase();

    return Boolean(email && authorEmail && email === authorEmail);
  }

  // ---------- Menú de acciones ----------

  /**
   * El menú se renderiza fuera de la tabla (ver knowledge-base.html) para que el
   * scroll de `.table-responsive` no lo recorte, así que se posiciona con
   * coordenadas fijas calculadas a partir del botón que lo abrió.
   */
  toggleActionsMenu(document: KnowledgeBaseDocument, event: MouseEvent): void {
    if (this.activeActionsDocument()?.id === document.id) {
      this.closeActionsMenu();
      return;
    }

    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();

    this.actionsMenuAnchor.set({ top: rect.top - 6, bottom: rect.bottom + 6, right: rect.right });
    this.activeActionsDocument.set(document);
  }

  isActionsMenuOpen(documentId: string): boolean {
    return this.activeActionsDocument()?.id === documentId;
  }

  getActionsMenuId(documentId: string): string {
    return `document-actions-${documentId}`;
  }

  getActionsToggleAriaLabel(title: string): string {
    return `Más acciones para ${title}`;
  }

  closeActionsMenu(restoreFocus = false): void {
    const activeDocument = this.activeActionsDocument();

    if (!activeDocument) {
      return;
    }

    this.activeActionsDocument.set(null);
    this.actionsMenuAnchor.set(null);

    if (restoreFocus) {
      document.getElementById(`document-actions-toggle-${activeDocument.id}`)?.focus();
    }
  }

  protected onDocumentClick(event: MouseEvent): void {
    if (!this.activeActionsDocument()) {
      return;
    }

    const target = event.target as HTMLElement;

    if (!target.closest('.document-row-actions') && !target.closest('.document-actions-menu')) {
      this.closeActionsMenu();
    }
  }

  /** Si el foco sale del menú (Tab) hacia algo que no es el propio menú ni su botón, se cierra. */
  protected onActionsMenuFocusOut(event: FocusEvent): void {
    const nextFocus = event.relatedTarget as HTMLElement | null;

    if (!nextFocus?.closest('.document-actions-menu, .document-row-actions')) {
      this.closeActionsMenu();
    }
  }

  // ---------- Subida ----------

  openDocumentForm(): void {
    this.clearMessages();
    this.showDocumentForm.set(true);
  }

  closeDocumentForm(): void {
    if (this.isUploading()) {
      return;
    }

    this.showDocumentForm.set(false);
  }

  uploadDocument(document: DocumentUpload): void {
    if (this.isUploading()) {
      return;
    }

    this.isUploading.set(true);
    this.clearMessages();

    this.knowledgeBaseService
      .createDocument(document)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => {
          this.recentlyCreated.add('documents', created.id);
          this.lastUploaded.set(created);
          this.isUploading.set(false);
          this.showDocumentForm.set(false);
          this.totalDocuments.update((total) => total + 1);
          this.successMessage.set('El documento se subió correctamente.');
          this.currentPage.set(0);
          this.loadDocuments();
        },
        error: (error: HttpErrorResponse) => {
          this.isUploading.set(false);
          this.uploadError.set(this.getUploadErrorMessage(error));
        },
      });
  }

  /** Deja un solo mensaje visible a la vez antes de iniciar una acción. */
  private clearMessages(): void {
    this.actionError.set('');
    this.uploadError.set('');
    this.successMessage.set('');
  }

  // ---------- Descarga y vista previa ----------

  downloadDocument(document: KnowledgeBaseDocument): void {
    this.fetchDocumentBlob(document, (blob, fileName) => this.saveBlob(blob, fileName));
  }

  isDownloading(document: KnowledgeBaseDocument): boolean {
    return this.downloadingId() === document.id;
  }

  openDocument(document: KnowledgeBaseDocument): void {
    // Cierra la vista anterior: cancela su petición, revoca su URL y la invalida.
    this.closeDocument();
    this.selectedDocument.set(document);

    // Solo los PDF se pueden mostrar; los demás ofrecen la descarga.
    if (!this.isPdf(document)) {
      return;
    }

    const requestId = ++this.previewRequestId;

    this.previewDocumentId = document.id;
    this.isPreviewLoading.set(true);

    this.previewSubscription = this.fetchDocumentBlob(
      document,
      (blob) => {
        // Solo la solicitud vigente crea y almacena una Blob URL.
        const url = URL.createObjectURL(blob);

        this.objectUrl = url;
        this.previewDocumentId = null;
        this.isPreviewLoading.set(false);
        this.documentUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));
      },
      () => {
        this.previewDocumentId = null;
        this.isPreviewLoading.set(false);
      },
      () => this.previewRequestId === requestId,
    );
  }

  closeDocument(): void {
    // El token invalida la respuesta aunque la suscripción ya se haya cerrado.
    this.previewRequestId++;
    this.previewSubscription?.unsubscribe();
    this.previewSubscription = null;

    if (this.previewDocumentId && this.downloadingId() === this.previewDocumentId) {
      this.downloadingId.set(null);
    }
    this.previewDocumentId = null;

    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }

    this.documentUrl.set(null);
    this.selectedDocument.set(null);
    this.isPreviewLoading.set(false);
  }

  /**
   * Descarga el Blob del backend y entrega el nombre real del archivo.
   * `isCurrent` permite ignorar respuestas de solicitudes reemplazadas: no
   * actualizan cargas, errores ni estado de descarga.
   */
  private fetchDocumentBlob(
    document: KnowledgeBaseDocument,
    onSuccess: (blob: Blob, fileName: string) => void,
    onError?: () => void,
    isCurrent: () => boolean = () => true,
  ): Subscription {
    this.downloadingId.set(document.id);
    this.actionError.set('');

    return this.knowledgeBaseService
      .downloadDocument(document.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (!isCurrent()) {
            return;
          }

          this.downloadingId.set(null);

          const blob = response.body;

          if (!blob) {
            onError?.();
            this.actionError.set('No se pudo obtener el archivo del documento.');
            return;
          }

          const fileName = this.getFileName(
            response.headers.get('Content-Disposition'),
            document.fileName,
          );

          onSuccess(blob, fileName);
        },
        error: (error: HttpErrorResponse) => {
          if (!isCurrent()) {
            return;
          }

          this.downloadingId.set(null);
          onError?.();
          this.actionError.set(this.getErrorMessage(error, 'No se pudo descargar el documento.'));
        },
      });
  }

  private saveBlob(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = fileName;

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);
  }

  /** Prefiere `filename*` (UTF-8) del backend y cae al nombre guardado. */
  private getFileName(contentDisposition: string | null, fallback: string): string {
    if (!contentDisposition) {
      return fallback;
    }

    const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(contentDisposition);

    if (utf8Match) {
      return decodeURIComponent(utf8Match[1]);
    }

    const match = /filename="?([^";]+)"?/i.exec(contentDisposition);

    return match ? match[1] : fallback;
  }

  isPdf(document: KnowledgeBaseDocument): boolean {
    return (
      document.contentType.startsWith('application/pdf') ||
      document.fileName.toLowerCase().endsWith('.pdf')
    );
  }

  // ---------- Eliminar ----------

  confirmDeleteDocument(document: KnowledgeBaseDocument): void {
    if (!this.canDelete(document)) {
      return;
    }

    this.clearMessages();
    this.documentToDelete.set(document);
  }

  cancelDeleteDocument(): void {
    if (this.isDeleting()) {
      return;
    }

    this.documentToDelete.set(null);
  }

  deleteDocument(): void {
    const document = this.documentToDelete();

    if (!document || this.isDeleting()) {
      return;
    }

    this.isDeleting.set(true);
    this.actionError.set('');

    this.knowledgeBaseService
      .deleteDocument(document.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.isDeleting.set(false);
          this.documentToDelete.set(null);

          if (this.lastUploaded()?.id === document.id) {
            this.lastUploaded.set(null);
          }

          if (this.selectedDocument()?.id === document.id) {
            this.closeDocument();
          }

          this.totalDocuments.update((total) => Math.max(0, total - 1));
          this.successMessage.set('El documento se eliminó correctamente.');
          this.reloadAfterDelete();
        },
        error: (error: HttpErrorResponse) => {
          this.isDeleting.set(false);
          this.actionError.set(this.getErrorMessage(error, 'No se pudo eliminar el documento.'));
        },
      });
  }

  /** Si se vacía la página actual, retrocede para no mostrar una lista vacía. */
  private reloadAfterDelete(): void {
    const isLastItemOnPage = this.documents().length === 1 && this.currentPage() > 0;

    if (isLastItemOnPage) {
      this.currentPage.update((page) => page - 1);
    }

    this.loadDocuments();
  }

  // ---------- Presentación ----------

  hasDescription(document: KnowledgeBaseDocument): boolean {
    return Boolean(document.description?.trim());
  }

  hasCategory(document: KnowledgeBaseDocument): boolean {
    return Boolean(document.category?.trim());
  }

  getAuthor(document: KnowledgeBaseDocument): string {
    return document.createdBy?.fullName?.trim() || document.createdBy?.email || 'Autor desconocido';
  }

  getFileTypeLabel(document: KnowledgeBaseDocument): string {
    const extension = document.fileName.split('.').pop();

    return extension ? extension.toUpperCase() : 'ARCHIVO';
  }

  getFileTypeBadgeClass(document: KnowledgeBaseDocument): string {
    const tone: Tone = FILE_TYPE_TONES[this.getFileTypeLabel(document)] ?? 'secondary';

    return `text-bg-${tone}`;
  }

  formatFileSize(bytes: number): string {
    if (!bytes || bytes <= 0) {
      return '—';
    }

    const units = ['B', 'KB', 'MB', 'GB'];
    const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    const value = bytes / 1024 ** index;

    return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
  }

  getDocumentDate(document: KnowledgeBaseDocument): string {
    const value = document.updatedAt ?? document.createdAt;

    if (!value) {
      return '—';
    }

    return formatDate(value, DATE_FORMAT, LOCALE);
  }

  // ---------- Errores ----------

  private getErrorMessage(error: HttpErrorResponse, fallback: string): string {
    return getHttpErrorMessage(error, fallback, ERROR_MESSAGES);
  }

  /**
   * El backend devuelve 400 (con `ProblemDetail`) para cualquier validación de
   * la subida: tamaño, extensión, firma del archivo o campos obligatorios.
   */
  private getUploadErrorMessage(error: HttpErrorResponse): string {
    if (error.status === 400) {
      return 'El documento no cumple los requisitos permitidos (PDF, DOCX, XLSX o PPTX, máximo 10 MB).';
    }

    return this.getErrorMessage(error, 'No se pudo subir el documento.');
  }
}
