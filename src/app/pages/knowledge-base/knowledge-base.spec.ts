import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthService, type AuthUser } from '@core/auth/auth.service';
import { environment } from '@env/environment';
import type { UserRole } from '@features/employees/models/employee.model';
import type {
  DocumentPage,
  KnowledgeBaseDocument,
} from '@features/knowledge-base/models/knowledge-base.model';
import { CONNECTION_ERROR_MESSAGE, SESSION_EXPIRED_MESSAGE } from '@shared/http-errors';
import { KnowledgeBase } from './knowledge-base';

describe('KnowledgeBase', () => {
  let fixture: ComponentFixture<KnowledgeBase>;
  let component: KnowledgeBase;
  let element: HTMLElement;
  let httpMock: HttpTestingController;

  const apiUrl = `${environment.apiUrl}/knowledge-base/documents`;

  const createUser = (role: UserRole): AuthUser => ({
    fullName: 'Laura Gutiérrez',
    email: 'laura.gutierrez@pigco.com',
    role,
    mustChangePassword: false,
  });

  const createDocument = (
    overrides: Partial<KnowledgeBaseDocument> = {},
  ): KnowledgeBaseDocument => ({
    id: 'a1b2c3d4-0001-4000-8000-000000000001',
    title: 'Manual de bienvenida',
    description: 'Guía de introducción para nuevos colaboradores.',
    category: 'Capital Humano (CCHH)',
    fileName: 'manual-bienvenida.pdf',
    contentType: 'application/pdf',
    fileSize: 2048,
    createdAt: '2026-11-10T10:00:00Z',
    createdBy: {
      id: 'a1b2c3d4-0002-4000-8000-000000000002',
      fullName: 'Laura Gutiérrez',
      email: 'laura.gutierrez@pigco.com',
      role: 'HUMAN_CAPITAL',
    },
    ...overrides,
  });

  const createPage = (
    content: KnowledgeBaseDocument[],
    number = 0,
    totalPages = 1,
    totalElements = content.length,
  ): DocumentPage => ({
    content,
    page: { number, size: 9, totalElements, totalPages },
  });

  const createFixture = async (role: UserRole = 'HUMAN_CAPITAL'): Promise<void> => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [KnowledgeBase],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { getCurrentUser: () => createUser(role) } },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(KnowledgeBase);
    component = fixture.componentInstance;
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  };

  const expectDocumentsRequest = (params: Record<string, string | number> = {}): TestRequest =>
    httpMock.expectOne(
      (request) =>
        request.url === apiUrl &&
        request.method === 'GET' &&
        Object.entries(params).every(([key, value]) => request.params.get(key) === String(value)),
    );

  const flushDocuments = async (
    content: KnowledgeBaseDocument[] = [createDocument()],
    number = 0,
    totalPages = 1,
    totalElements = content.length,
  ): Promise<void> => {
    expectDocumentsRequest({ page: number, size: 9 }).flush(
      createPage(content, number, totalPages, totalElements),
    );
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const findButton = (text: string): HTMLButtonElement | undefined =>
    Array.from(element.querySelectorAll('button')).find((button) =>
      button.textContent?.includes(text),
    );

  const defaultDocumentId = 'a1b2c3d4-0001-4000-8000-000000000001';

  /** Abre el menú de acciones de la fila de un documento (botón "..."). */
  const openRowMenu = (documentId: string = defaultDocumentId): void => {
    element.querySelector<HTMLButtonElement>(`#document-actions-toggle-${documentId}`)?.click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await createFixture();

    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:test'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  it('carga los documentos desde el backend al iniciar', async () => {
    await flushDocuments();

    expect(component.documents().length).toBe(1);
    expect(component.categoryCount()).toBe(1);
    expect(element.textContent).toContain('Manual de bienvenida');
    expect(element.textContent).toContain('1 resultado');
  });

  it('conserva el total del repositorio al buscar y lo actualiza al limpiar', async () => {
    await flushDocuments([createDocument()], 0, 3, 25);

    expect(component.totalDocuments()).toBe(25);
    expect(component.hasActiveFilters()).toBe(false);

    component.onSearch('manual');
    expectDocumentsRequest({ page: 0, size: 9, search: 'manual' }).flush(
      createPage([createDocument()], 0, 1, 2),
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.hasActiveFilters()).toBe(true);
    expect(component.totalElements()).toBe(2);
    expect(component.totalDocuments()).toBe(25);
    expect(element.textContent).toContain('2 resultados');

    component.clearFilters();
    expectDocumentsRequest({ page: 0, size: 9 }).flush(createPage([createDocument()], 0, 3, 26));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.totalDocuments()).toBe(26);
    expect(element.textContent).toContain('26 resultados');
  });

  it('filtra desde el selector de categoría', async () => {
    await flushDocuments();

    // 'Capital Humano (CCHH)' es la categoría del documento ya cargado, así que
    // existe como <option> en el selector (ver `knownCategories`).
    const categorySelect = element.querySelector<HTMLSelectElement>('#categoryFilter');

    if (!categorySelect) {
      throw new Error('No se encontró el filtro de categoría.');
    }

    categorySelect.value = 'Capital Humano (CCHH)';
    categorySelect.dispatchEvent(new Event('change'));

    expectDocumentsRequest({ page: 0, size: 9, category: 'Capital Humano (CCHH)' }).flush(
      createPage([]),
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.categoryFilter()).toBe('Capital Humano (CCHH)');
  });

  it('busca documentos en el backend', async () => {
    await flushDocuments();

    component.onSearch('manual');
    expectDocumentsRequest({ page: 0, size: 9, search: 'manual' }).flush(
      createPage([createDocument({ title: 'Manual de uso de la plataforma' })]),
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.searchTerm()).toBe('manual');
    expect(element.textContent).toContain('Manual de uso de la plataforma');
  });

  it('filtra documentos por categoría en el backend', async () => {
    await flushDocuments();

    component.onCategoryFilterChange('Políticas');
    expectDocumentsRequest({ page: 0, size: 9, category: 'Políticas' }).flush(
      createPage([
        createDocument({
          id: 'documento-2',
          title: 'Política de vacaciones',
          category: 'Políticas',
        }),
      ]),
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.categoryFilter()).toBe('Políticas');
    expect(element.textContent).toContain('Política de vacaciones');
  });

  it('limpia la búsqueda y la categoría', async () => {
    await flushDocuments();

    component.onSearch('manual');
    expectDocumentsRequest({ page: 0, size: 9, search: 'manual' }).flush(
      createPage([createDocument()]),
    );
    await fixture.whenStable();

    component.onCategoryFilterChange('Capital Humano (CCHH)');
    expectDocumentsRequest({
      page: 0,
      size: 9,
      search: 'manual',
      category: 'Capital Humano (CCHH)',
    }).flush(createPage([createDocument()]));
    await fixture.whenStable();

    component.clearFilters();
    const request = expectDocumentsRequest({ page: 0, size: 9 });

    expect(request.request.params.has('search')).toBe(false);
    expect(request.request.params.has('category')).toBe(false);

    request.flush(createPage([createDocument()]));
    await fixture.whenStable();

    expect(component.searchTerm()).toBe('');
    expect(component.categoryFilter()).toBe('');
  });

  it('navega a la siguiente página', async () => {
    await flushDocuments([createDocument()], 0, 2, 2);

    component.nextPage();
    expectDocumentsRequest({ page: 1, size: 9 }).flush(
      createPage([createDocument({ id: 'documento-2' })], 1, 2, 2),
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.currentPage()).toBe(1);
    expect(component.currentPageNumber()).toBe(2);
  });

  it('un colaborador solo puede eliminar sus propios documentos', async () => {
    await createFixture('COLLABORATOR');
    await flushDocuments([
      createDocument({ id: 'propio', title: 'Documento propio' }),
      createDocument({
        id: 'ajeno',
        title: 'Documento ajeno',
        createdBy: {
          id: 'otro-usuario',
          fullName: 'Otro Colaborador',
          email: 'otro.colaborador@pigco.com',
          role: 'COLLABORATOR',
        },
      }),
    ]);

    openRowMenu('propio');
    expect(findButton('Eliminar')).toBeDefined();

    openRowMenu('ajeno');
    expect(findButton('Eliminar')).toBeUndefined();
  });

  it('Capital Humano (CCHH) puede eliminar cualquier documento', async () => {
    await createFixture();
    await flushDocuments([
      createDocument({ id: 'propio' }),
      createDocument({
        id: 'ajeno',
        createdBy: {
          id: 'otro-usuario',
          fullName: 'Otro Colaborador',
          email: 'otro.colaborador@pigco.com',
          role: 'COLLABORATOR',
        },
      }),
    ]);

    openRowMenu('propio');
    expect(findButton('Eliminar')).toBeDefined();

    openRowMenu('ajeno');
    expect(findButton('Eliminar')).toBeDefined();
  });

  const submitDocumentForm = (values: {
    title: string;
    description?: string;
    category?: string;
    /** Respuesta del POST; por omisión, un documento con el título enviado. */
    response?: Partial<KnowledgeBaseDocument>;
  }): { body: FormData; file: File } => {
    findButton('Agregar documento')?.click();
    fixture.detectChanges();

    const titleInput = element.querySelector<HTMLInputElement>('#title');
    const descriptionInput = element.querySelector<HTMLTextAreaElement>('#description');
    const categoryInput = element.querySelector<HTMLInputElement>('#category');
    const fileInput = element.querySelector<HTMLInputElement>('#documentFile');
    const file = new File(['contenido'], 'manual.pdf', { type: 'application/pdf' });

    if (!titleInput || !descriptionInput || !categoryInput || !fileInput) {
      throw new Error('No se encontraron los campos del formulario.');
    }

    titleInput.value = values.title;
    titleInput.dispatchEvent(new Event('input'));

    if (values.description) {
      descriptionInput.value = values.description;
      descriptionInput.dispatchEvent(new Event('input'));
    }

    if (values.category) {
      categoryInput.value = values.category;
      categoryInput.dispatchEvent(new Event('input'));
    }

    Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] });
    fileInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const submit = element.querySelector<HTMLButtonElement>(
      'app-document-form button[type="submit"]',
    );

    expect(submit?.disabled).toBe(false);
    submit?.click();

    const request = httpMock.expectOne(
      (candidate) => candidate.url === apiUrl && candidate.method === 'POST',
    );
    const body = request.request.body as FormData;

    request.flush(createDocument({ title: values.title, ...values.response }));

    return { body, file };
  };

  it('sube un documento con FormData y envía la categoría escrita', async () => {
    await flushDocuments();

    const { body, file } = submitDocumentForm({
      title: 'Nuevo manual',
      description: 'Descripción del manual',
      category: 'Capital Humano (CCHH)',
    });

    expect(body.get('title')).toBe('Nuevo manual');
    expect(body.get('description')).toBe('Descripción del manual');
    expect(body.get('category')).toBe('Capital Humano (CCHH)');
    expect(body.get('file')).toBe(file);

    expectDocumentsRequest({ page: 0, size: 9 }).flush(
      createPage([createDocument({ title: 'Nuevo manual' })]),
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.textContent).toContain('El documento se subió correctamente.');
  });

  it('muestra el documento recién subido al inicio aunque el backend lo devuelva en otra página', async () => {
    await flushDocuments();

    submitDocumentForm({
      title: 'Política de home office',
      response: { id: 'recien-subido', createdAt: '2026-11-22T18:00:00Z' },
    });

    // El backend aún no ordena por fecha: la primera página no incluye el nuevo documento.
    expectDocumentsRequest({ page: 0, size: 9 }).flush(createPage([createDocument()]));
    await fixture.whenStable();
    fixture.detectChanges();

    const firstRow = element.querySelector('.document-table tbody tr');

    expect(firstRow?.textContent).toContain('Política de home office');
  });

  it('no envía categoría ni descripción cuando están vacías', async () => {
    await flushDocuments();

    const { body } = submitDocumentForm({ title: 'Nuevo manual' });

    expect(body.get('description')).toBeNull();
    expect(body.get('category')).toBeNull();

    expectDocumentsRequest({ page: 0, size: 9 }).flush(
      createPage([createDocument({ title: 'Nuevo manual' })]),
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.textContent).toContain('El documento se subió correctamente.');
  });

  it('muestra la validación del backend cuando la subida responde 400', async () => {
    await flushDocuments();

    findButton('Agregar documento')?.click();
    fixture.detectChanges();

    const titleInput = element.querySelector<HTMLInputElement>('#title') as HTMLInputElement;

    titleInput.value = 'Manual';
    titleInput.dispatchEvent(new Event('input'));

    const fileInput = element.querySelector<HTMLInputElement>('#documentFile') as HTMLInputElement;
    const file = new File(['x'], 'manual.pdf', { type: 'application/pdf' });

    Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] });
    fileInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    element.querySelector<HTMLButtonElement>('app-document-form button[type="submit"]')?.click();
    fixture.detectChanges();

    httpMock
      .expectOne((request) => request.method === 'POST' && request.url === apiUrl)
      .flush(
        {
          status: 400,
          title: 'Invalid request data',
          detail: 'File exceeds the maximum allowed size of 10 MB',
        },
        { status: 400, statusText: 'Bad Request' },
      );
    fixture.detectChanges();

    expect(element.textContent).toContain(
      'El documento no cumple los requisitos permitidos (PDF, DOCX, XLSX o PPTX, máximo 10 MB).',
    );
  });

  it('descarga el archivo del backend', async () => {
    await flushDocuments();

    openRowMenu();
    findButton('Descargar')?.click();

    httpMock
      .expectOne(`${apiUrl}/a1b2c3d4-0001-4000-8000-000000000001/file`)
      .flush(new Blob(['contenido'], { type: 'application/pdf' }), {
        headers: { 'Content-Disposition': 'attachment; filename="manual-bienvenida.pdf"' },
      });
    await fixture.whenStable();

    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it('elimina un documento después de confirmar', async () => {
    await flushDocuments();

    openRowMenu();
    findButton('Eliminar')?.click();
    fixture.detectChanges();

    const modal = element.querySelector('.modal');

    expect(modal?.textContent).toContain('Confirmar eliminación');

    modal?.querySelector<HTMLButtonElement>('.btn-danger')?.click();

    httpMock
      .expectOne(
        (request) =>
          request.method === 'DELETE' &&
          request.url === `${apiUrl}/a1b2c3d4-0001-4000-8000-000000000001`,
      )
      .flush(null, { status: 204, statusText: 'No Content' });

    expectDocumentsRequest({ page: 0, size: 9 }).flush(createPage([]));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.textContent).toContain('El documento se eliminó correctamente.');
  });

  it('no cierra el formulario al hacer clic en el fondo; solo con la X', async () => {
    await flushDocuments();

    findButton('Agregar documento')?.click();
    fixture.detectChanges();

    const modal = element.querySelector<HTMLElement>('.modal') as HTMLElement;
    modal.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();

    expect(component.showDocumentForm()).toBe(true);

    modal.querySelector<HTMLButtonElement>('.btn-close')?.click();
    fixture.detectChanges();

    expect(component.showDocumentForm()).toBe(false);
    expect(element.querySelector('.modal')).toBeNull();
  });

  it('mantiene el formulario abierto al hacer clic afuera mientras se sube', async () => {
    await flushDocuments();

    findButton('Agregar documento')?.click();
    fixture.detectChanges();

    const titleInput = element.querySelector<HTMLInputElement>('#title') as HTMLInputElement;
    titleInput.value = 'Manual';
    titleInput.dispatchEvent(new Event('input'));

    const fileInput = element.querySelector<HTMLInputElement>('#documentFile') as HTMLInputElement;
    const file = new File(['contenido'], 'manual.pdf', { type: 'application/pdf' });

    Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] });
    fileInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    element.querySelector<HTMLButtonElement>('app-document-form button[type="submit"]')?.click();
    fixture.detectChanges();

    expect(component.isUploading()).toBe(true);

    const modal = element.querySelector<HTMLElement>('.modal') as HTMLElement;
    modal.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();

    expect(component.showDocumentForm()).toBe(true);
    expect(modal.querySelector<HTMLButtonElement>('.btn-close')?.disabled).toBe(true);

    httpMock
      .expectOne((request) => request.method === 'POST' && request.url === apiUrl)
      .flush(createDocument());
    await fixture.whenStable();

    expectDocumentsRequest({ page: 0, size: 9 }).flush(createPage([]));
    await fixture.whenStable();
  });

  it('cierra la vista previa con la X y libera el archivo temporal', async () => {
    await flushDocuments();

    openRowMenu();
    findButton('Ver')?.click();
    fixture.detectChanges();

    httpMock
      .expectOne(`${apiUrl}/a1b2c3d4-0001-4000-8000-000000000001/file`)
      .flush(new Blob(['contenido'], { type: 'application/pdf' }));
    await fixture.whenStable();
    fixture.detectChanges();

    const modal = element.querySelector<HTMLElement>('.modal') as HTMLElement;
    modal.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();

    expect(component.selectedDocument()).not.toBeNull();

    modal.querySelector<HTMLButtonElement>('.btn-close')?.click();
    fixture.detectChanges();

    expect(component.selectedDocument()).toBeNull();
    expect(component.documentUrl()).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
  });

  it('no cierra la confirmación al hacer clic en el fondo; solo con Cancelar', async () => {
    await flushDocuments();

    openRowMenu();
    findButton('Eliminar')?.click();
    fixture.detectChanges();

    const modal = element.querySelector<HTMLElement>('.modal') as HTMLElement;
    modal.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();

    expect(component.documentToDelete()).not.toBeNull();

    findButton('Cancelar')?.click();
    fixture.detectChanges();

    expect(component.documentToDelete()).toBeNull();
    expect(element.querySelector('.modal')).toBeNull();
  });

  describe('la tecla Escape no cierra los modales', () => {
    const pressEscape = (): void => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
    };

    it('mantiene el formulario abierto al presionar Escape', async () => {
      await flushDocuments();

      findButton('Agregar documento')?.click();
      fixture.detectChanges();

      expect(component.showDocumentForm()).toBe(true);

      pressEscape();

      expect(component.showDocumentForm()).toBe(true);
      expect(element.querySelector('.modal')).not.toBeNull();
    });

    it('no cierra el formulario con Escape mientras se sube', async () => {
      await flushDocuments();

      findButton('Agregar documento')?.click();
      fixture.detectChanges();

      const titleInput = element.querySelector<HTMLInputElement>('#title') as HTMLInputElement;

      titleInput.value = 'Manual';
      titleInput.dispatchEvent(new Event('input'));

      const fileInput = element.querySelector<HTMLInputElement>(
        '#documentFile',
      ) as HTMLInputElement;
      const file = new File(['contenido'], 'manual.pdf', { type: 'application/pdf' });

      Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] });
      fileInput.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      element.querySelector<HTMLButtonElement>('app-document-form button[type="submit"]')?.click();
      fixture.detectChanges();

      pressEscape();

      expect(component.showDocumentForm()).toBe(true);

      httpMock
        .expectOne((request) => request.method === 'POST' && request.url === apiUrl)
        .flush(createDocument());
      expectDocumentsRequest({ page: 0, size: 9 }).flush(createPage([]));
      await fixture.whenStable();
    });

    it('mantiene la confirmación de eliminación abierta al presionar Escape', async () => {
      await flushDocuments();

      openRowMenu();
      findButton('Eliminar')?.click();
      fixture.detectChanges();

      expect(component.documentToDelete()).not.toBeNull();

      pressEscape();

      expect(component.documentToDelete()).not.toBeNull();
      expect(element.querySelector('.modal')).not.toBeNull();
    });

    it('no cierra la confirmación con Escape mientras se elimina', async () => {
      await flushDocuments();

      openRowMenu();
      findButton('Eliminar')?.click();
      fixture.detectChanges();

      element
        .querySelector<HTMLElement>('.modal')
        ?.querySelector<HTMLButtonElement>('.btn-danger')
        ?.click();
      fixture.detectChanges();

      pressEscape();

      expect(component.documentToDelete()).not.toBeNull();

      httpMock
        .expectOne(
          (request) =>
            request.method === 'DELETE' &&
            request.url === `${apiUrl}/a1b2c3d4-0001-4000-8000-000000000001`,
        )
        .flush(null, { status: 204, statusText: 'No Content' });
      expectDocumentsRequest({ page: 0, size: 9 }).flush(createPage([]));
      await fixture.whenStable();
    });

    it('mantiene la vista previa abierta al presionar Escape', async () => {
      await flushDocuments();

      openRowMenu();
      findButton('Ver')?.click();
      fixture.detectChanges();

      httpMock
        .expectOne(`${apiUrl}/a1b2c3d4-0001-4000-8000-000000000001/file`)
        .flush(new Blob(['contenido'], { type: 'application/pdf' }));
      await fixture.whenStable();
      fixture.detectChanges();

      pressEscape();

      expect(component.selectedDocument()).not.toBeNull();
      expect(component.documentUrl()).not.toBeNull();
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    });
  });

  describe('errores de carga dentro del modal', () => {
    const fillAndSubmit = (): void => {
      findButton('Agregar documento')?.click();
      fixture.detectChanges();

      const titleInput = element.querySelector<HTMLInputElement>('#title') as HTMLInputElement;

      titleInput.value = 'Manual de prueba';
      titleInput.dispatchEvent(new Event('input'));

      const fileInput = element.querySelector<HTMLInputElement>(
        '#documentFile',
      ) as HTMLInputElement;
      const file = new File(['contenido'], 'manual.pdf', { type: 'application/pdf' });

      Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] });
      fileInput.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      element.querySelector<HTMLButtonElement>('app-document-form button[type="submit"]')?.click();
      fixture.detectChanges();
    };

    const failUpload = (status: number): void => {
      httpMock
        .expectOne((request) => request.method === 'POST' && request.url === apiUrl)
        .flush(
          { status, title: 'Error', detail: 'Fallo simulado' },
          { status, statusText: 'Error' },
        );
      fixture.detectChanges();
    };

    const modalAlertText = (): string | undefined =>
      element.querySelector<HTMLElement>('.modal .alert-danger')?.textContent ?? undefined;

    it('muestra el error 400 dentro del modal y conserva los datos capturados', async () => {
      await flushDocuments();
      fillAndSubmit();
      failUpload(400);

      const titleInput = element.querySelector<HTMLInputElement>('#title') as HTMLInputElement;

      expect(component.showDocumentForm()).toBe(true);
      expect(element.querySelector('.modal')).not.toBeNull();
      expect(element.querySelector<HTMLElement>('.modal .alert-danger')?.getAttribute('role')).toBe(
        'alert',
      );
      expect(modalAlertText()).toContain(
        'El documento no cumple los requisitos permitidos (PDF, DOCX, XLSX o PPTX, máximo 10 MB).',
      );
      expect(titleInput.value).toBe('Manual de prueba');
      expect(element.querySelector('.modal')?.textContent).toContain('manual.pdf');
    });

    it('muestra dentro del modal los errores 401, 403 y 0', async () => {
      await flushDocuments();

      const cases: [number, string][] = [
        [401, SESSION_EXPIRED_MESSAGE],
        [403, 'No tienes permiso para realizar esta operación.'],
        [0, CONNECTION_ERROR_MESSAGE],
      ];

      for (const [status, message] of cases) {
        fillAndSubmit();
        failUpload(status);

        expect(component.showDocumentForm()).toBe(true);
        expect(modalAlertText()).toContain(message);

        element.querySelector<HTMLButtonElement>('.modal .btn-close')?.click();
        fixture.detectChanges();
      }
    });

    it('permite reintentar la carga tras un error y limpia el mensaje', async () => {
      await flushDocuments();
      fillAndSubmit();
      failUpload(400);

      expect(modalAlertText()).toContain('El documento no cumple los requisitos permitidos');

      element.querySelector<HTMLButtonElement>('app-document-form button[type="submit"]')?.click();
      fixture.detectChanges();

      expect(modalAlertText()).toBeUndefined();
      expect(component.isUploading()).toBe(true);

      httpMock
        .expectOne((request) => request.method === 'POST' && request.url === apiUrl)
        .flush(createDocument({ title: 'Manual de prueba' }));
      expectDocumentsRequest({ page: 0, size: 9 }).flush(createPage([]));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.showDocumentForm()).toBe(false);
      expect(component.uploadError()).toBe('');
      expect(element.textContent).toContain('El documento se subió correctamente.');
    });

    it('conserva los errores de otras acciones fuera del modal de carga', async () => {
      await flushDocuments();
      fillAndSubmit();
      failUpload(403);

      expect(modalAlertText()).toContain('No tienes permiso para realizar esta operación.');
      expect(component.actionError()).toBe('');

      element.querySelector<HTMLButtonElement>('.modal .btn-close')?.click();
      fixture.detectChanges();

      openRowMenu();
      findButton('Eliminar')?.click();
      fixture.detectChanges();
      element
        .querySelector<HTMLElement>('.modal')
        ?.querySelector<HTMLButtonElement>('.btn-danger')
        ?.click();
      fixture.detectChanges();

      httpMock
        .expectOne((request) => request.method === 'DELETE' && request.url.startsWith(`${apiUrl}/`))
        .flush({ status: 500, title: 'Error' }, { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(component.actionError()).toBe('No se pudo eliminar el documento.');
      expect(
        Array.from(element.querySelectorAll('.alert-danger')).some((alert) =>
          alert.textContent?.includes('No se pudo eliminar el documento.'),
        ),
      ).toBe(true);
    });
  });

  describe('solicitudes concurrentes de vista previa', () => {
    const documentId = 'a1b2c3d4-0001-4000-8000-000000000001';
    const fileUrl = `${apiUrl}/${documentId}/file`;

    const openPreview = (document: KnowledgeBaseDocument): void => {
      component.openDocument(document);
      fixture.detectChanges();
    };

    const closePreview = (): void => {
      element.querySelector<HTMLButtonElement>('.modal .btn-close')?.click();
      fixture.detectChanges();
    };

    it('cancela la solicitud anterior al reabrir el mismo documento', async () => {
      await flushDocuments();
      const document = component.documents()[0];

      openPreview(document);
      const first = httpMock.expectOne(fileUrl);
      expect(first.cancelled).toBe(false);

      openPreview(document);
      expect(first.cancelled).toBe(true);

      httpMock.expectOne(fileUrl).flush(new Blob(['contenido'], { type: 'application/pdf' }));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
      expect(component.isPreviewLoading()).toBe(false);
      expect(component.downloadingId()).toBeNull();
      expect(component.documentUrl()).not.toBeNull();
      expect(component.actionError()).toBe('');
    });

    it('descarta la solicitud anterior al cambiar de documento durante la descarga', async () => {
      await flushDocuments([
        createDocument(),
        createDocument({ id: 'documento-2', title: 'Política de vacaciones' }),
      ]);

      openPreview(component.documents()[0]);
      const first = httpMock.expectOne(fileUrl);

      openPreview(component.documents()[1]);
      expect(first.cancelled).toBe(true);

      httpMock
        .expectOne(`${apiUrl}/documento-2/file`)
        .flush(new Blob(['contenido'], { type: 'application/pdf' }));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
      expect(component.selectedDocument()?.id).toBe('documento-2');
      expect(component.isPreviewLoading()).toBe(false);
      expect(component.downloadingId()).toBeNull();
    });

    it('cancela la petición pendiente y libera el estado al cerrar la vista previa', async () => {
      await flushDocuments();

      openPreview(component.documents()[0]);
      const request = httpMock.expectOne(fileUrl);
      expect(request.cancelled).toBe(false);

      closePreview();

      expect(request.cancelled).toBe(true);
      expect(() => request.flush(new Blob(['tardía']))).toThrow();
      expect(component.selectedDocument()).toBeNull();
      expect(component.documentUrl()).toBeNull();
      expect(component.isPreviewLoading()).toBe(false);
      expect(component.downloadingId()).toBeNull();
      expect(URL.createObjectURL).not.toHaveBeenCalled();
    });

    it('revoca la Blob URL anterior al abrir otra vista previa', async () => {
      await flushDocuments();

      openPreview(component.documents()[0]);
      httpMock.expectOne(fileUrl).flush(new Blob(['primero'], { type: 'application/pdf' }));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();

      openPreview(component.documents()[0]);
      httpMock.expectOne(fileUrl).flush(new Blob(['segundo'], { type: 'application/pdf' }));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
      expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
      expect(component.documentUrl()).not.toBeNull();
    });

    it('muestra el error de la solicitud vigente y no el de la cancelada', async () => {
      await flushDocuments();
      const document = component.documents()[0];

      openPreview(document);
      const stale = httpMock.expectOne(fileUrl);

      openPreview(document);
      expect(stale.cancelled).toBe(true);
      expect(() =>
        stale.error(new ProgressEvent('error'), { status: 500, statusText: 'Server Error' }),
      ).toThrow();

      httpMock
        .expectOne(fileUrl)
        .error(new ProgressEvent('error'), { status: 403, statusText: 'Forbidden' });
      fixture.detectChanges();

      expect(component.actionError()).toBe('No tienes permiso para realizar esta operación.');
      expect(component.isPreviewLoading()).toBe(false);
      expect(component.downloadingId()).toBeNull();
      expect(URL.createObjectURL).not.toHaveBeenCalled();
      expect(component.selectedDocument()).not.toBeNull();

      // El documento es un PDF: el modal debe mostrar el error real (no el mensaje
      // genérico de "formato no soportado") y ofrecer reintentar.
      const modal = element.querySelector<HTMLElement>('.modal');

      expect(modal?.textContent).toContain('No tienes permiso para realizar esta operación.');
      expect(modal?.textContent).not.toContain('Vista previa no disponible');
      expect(findButton('Reintentar vista previa')).toBeDefined();
    });

    it('ignora una respuesta tardía que llega después de la solicitud vigente', async () => {
      await flushDocuments();
      const document = component.documents()[0];

      openPreview(document);
      const stale = httpMock.expectOne(fileUrl);

      openPreview(document);
      httpMock.expectOne(fileUrl).flush(new Blob(['vigente'], { type: 'application/pdf' }));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.documentUrl()).not.toBeNull();
      expect(URL.createObjectURL).toHaveBeenCalledTimes(1);

      expect(stale.cancelled).toBe(true);
      expect(() => stale.flush(new Blob(['tardía'], { type: 'application/pdf' }))).toThrow();
      expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
      expect(component.documentUrl()).not.toBeNull();
      expect(component.isPreviewLoading()).toBe(false);
    });
  });
});
