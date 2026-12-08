import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '@env/environment';
import type {
  DocumentPage,
  KnowledgeBaseDocument,
} from '@features/knowledge-base/models/knowledge-base.model';
import { KnowledgeBaseService } from './knowledge-base.service';

describe('KnowledgeBaseService', () => {
  let service: KnowledgeBaseService;
  let httpMock: HttpTestingController;

  const apiUrl = `${environment.apiUrl}/knowledge-base/documents`;

  const document: KnowledgeBaseDocument = {
    id: 'a1b2c3d4-0001-4000-8000-000000000001',
    title: 'Manual de bienvenida',
    fileName: 'manual.pdf',
    contentType: 'application/pdf',
    fileSize: 2048,
    createdAt: '2026-11-10T15:00:00Z',
    description: 'Guía para nuevos colaboradores',
    category: 'Onboarding',
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(KnowledgeBaseService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe('getDocuments', () => {
    const page: DocumentPage = {
      content: [document],
      page: { number: 0, size: 9, totalElements: 1, totalPages: 1 },
    };

    it('arma la URL con page, size, search y category', async () => {
      const response = firstValueFrom(
        service.getDocuments({ page: 2, size: 9, search: 'manual', category: 'Onboarding' }),
      );
      const request = httpMock.expectOne((req) => req.url === apiUrl);

      expect(request.request.method).toBe('GET');
      expect(request.request.params.get('page')).toBe('2');
      expect(request.request.params.get('size')).toBe('9');
      expect(request.request.params.get('search')).toBe('manual');
      expect(request.request.params.get('category')).toBe('Onboarding');
      request.flush(page);

      await expect(response).resolves.toEqual(page);
    });

    it('entrega los documentos del más reciente al más antiguo', async () => {
      const response = firstValueFrom(service.getDocuments({ page: 0, size: 9 }));

      httpMock
        .expectOne((req) => req.url === apiUrl)
        .flush({
          content: [
            { ...document, id: 'old', createdAt: '2026-11-01T10:00:00Z' },
            { ...document, id: 'new', createdAt: '2026-11-20T10:00:00Z' },
          ],
          page: { number: 0, size: 9, totalElements: 2, totalPages: 1 },
        });

      const result = await response;
      expect(result.content.map(({ id }) => id)).toEqual(['new', 'old']);
    });

    it('envía page=0 y omite search y category vacíos o en blanco', async () => {
      const response = firstValueFrom(
        service.getDocuments({ page: 0, size: 9, search: '   ', category: '' }),
      );
      const request = httpMock.expectOne((req) => req.url === apiUrl);

      expect(request.request.params.get('page')).toBe('0');
      expect(request.request.params.get('size')).toBe('9');
      expect(request.request.params.has('search')).toBe(false);
      expect(request.request.params.has('category')).toBe(false);
      request.flush(page);

      await response;
    });

    it('recorta los espacios de search y category', async () => {
      const response = firstValueFrom(
        service.getDocuments({ search: '  manual  ', category: ' Capital Humano (CCHH) ' }),
      );
      const request = httpMock.expectOne((req) => req.url === apiUrl);

      expect(request.request.params.get('search')).toBe('manual');
      expect(request.request.params.get('category')).toBe('Capital Humano (CCHH)');
      request.flush(page);

      await response;
    });

    it('no envía parámetros cuando no hay filtros', async () => {
      const response = firstValueFrom(service.getDocuments());
      const request = httpMock.expectOne(apiUrl);

      expect(request.request.params.keys()).toEqual([]);
      request.flush(page);

      await response;
    });
  });

  describe('createDocument', () => {
    it('empaqueta los campos en FormData (POST /knowledge-base/documents)', async () => {
      const file = new File(['contenido'], 'manual.pdf', { type: 'application/pdf' });

      const response = firstValueFrom(
        service.createDocument({
          title: 'Manual de bienvenida',
          description: '  Guía para nuevos colaboradores  ',
          category: 'Onboarding',
          file,
        }),
      );
      const request = httpMock.expectOne(apiUrl);
      const body = request.request.body as FormData;

      expect(request.request.method).toBe('POST');
      expect(body).toBeInstanceOf(FormData);
      expect(body.get('title')).toBe('Manual de bienvenida');
      expect(body.get('description')).toBe('Guía para nuevos colaboradores');
      expect(body.get('category')).toBe('Onboarding');
      expect(body.get('file')).toBe(file);
      request.flush(document);

      await expect(response).resolves.toEqual(document);
    });

    it('omite description y category cuando no tienen contenido', async () => {
      const file = new File(['contenido'], 'manual.pdf', { type: 'application/pdf' });

      const response = firstValueFrom(
        service.createDocument({ title: 'Manual', description: '   ', file }),
      );
      const request = httpMock.expectOne(apiUrl);
      const body = request.request.body as FormData;

      expect(body.get('title')).toBe('Manual');
      expect(body.has('description')).toBe(false);
      expect(body.has('category')).toBe(false);
      expect(body.get('file')).toBe(file);
      request.flush(document);

      await response;
    });
  });

  describe('downloadDocument', () => {
    it('solicita el archivo como blob (GET /knowledge-base/documents/{id}/file)', async () => {
      const response = firstValueFrom(service.downloadDocument(document.id));
      const request = httpMock.expectOne(`${apiUrl}/${document.id}/file`);

      expect(request.request.method).toBe('GET');
      expect(request.request.responseType).toBe('blob');

      const blob = new Blob(['%PDF'], { type: 'application/pdf' });
      request.flush(blob, {
        headers: { 'Content-Disposition': 'attachment; filename="manual.pdf"' },
      });

      const result = await response;

      expect(result.body).toBeInstanceOf(Blob);
      expect(result.headers.get('Content-Disposition')).toBe('attachment; filename="manual.pdf"');
    });
  });

  describe('deleteDocument', () => {
    it('elimina un documento (DELETE /knowledge-base/documents/{id})', async () => {
      const response = firstValueFrom(service.deleteDocument(document.id), {
        defaultValue: undefined,
      });
      const request = httpMock.expectOne(`${apiUrl}/${document.id}`);

      expect(request.request.method).toBe('DELETE');
      request.flush(null, { status: 204, statusText: 'No Content' });

      await expect(response).resolves.toBeNull();
    });
  });
});
