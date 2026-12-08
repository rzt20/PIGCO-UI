import { HttpClient, HttpParams, type HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import { environment } from '@env/environment';
import { sortByNewest } from '@shared/utils';
import type {
  DocumentFilters,
  DocumentPage,
  DocumentUpload,
  KnowledgeBaseDocument,
} from '@features/knowledge-base/models/knowledge-base.model';

/**
 * Cliente HTTP del módulo de Base de conocimiento.
 *
 * Contrato: `open-api/open-api.yaml` → `/knowledge-base/documents`.
 */
@Injectable({
  providedIn: 'root',
})
export class KnowledgeBaseService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/knowledge-base/documents`;

  /** GET /knowledge-base/documents */
  getDocuments(filters: DocumentFilters = {}): Observable<DocumentPage> {
    let params = new HttpParams();

    if (filters.page !== undefined) {
      params = params.set('page', filters.page);
    }

    if (filters.size !== undefined) {
      params = params.set('size', filters.size);
    }

    const search = filters.search?.trim();

    if (search) {
      params = params.set('search', search);
    }

    const category = filters.category?.trim();

    if (category) {
      params = params.set('category', category);
    }

    // Más recientes primero. Nota: el backend aún no ordena esta consulta, así que entre
    // páginas el orden depende de él; aquí se garantiza dentro de cada página.
    return this.http
      .get<DocumentPage>(this.apiUrl, { params })
      .pipe(map((page) => ({ ...page, content: sortByNewest(page.content) })));
  }

  /** POST /knowledge-base/documents */
  createDocument(document: DocumentUpload): Observable<KnowledgeBaseDocument> {
    const body = new FormData();

    body.append('title', document.title);

    if (document.description?.trim()) {
      body.append('description', document.description.trim());
    }

    if (document.category) {
      body.append('category', document.category);
    }

    body.append('file', document.file);

    return this.http.post<KnowledgeBaseDocument>(this.apiUrl, body);
  }

  /** GET /knowledge-base/documents/{documentId}/file */
  downloadDocument(documentId: string): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.apiUrl}/${documentId}/file`, {
      observe: 'response',
      responseType: 'blob',
    });
  }

  /** DELETE /knowledge-base/documents/{documentId} */
  deleteDocument(documentId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${documentId}`);
  }
}
