import type { UserRole } from '@features/employees/models/employee.model';

export type DocumentFileType = 'PDF' | 'DOCX' | 'XLSX' | 'PPTX';

/** UserResource (datos que muestra la base de conocimiento). */
export interface DocumentAuthor {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
}

/** DocumentResource */
export interface KnowledgeBaseDocument {
  id: string;
  title: string;
  fileName: string;
  contentType: string;
  /** Tamaño en bytes. */
  fileSize: number;
  createdAt: string;
  description?: string;
  category?: string;
  updatedAt?: string;
  createdBy?: DocumentAuthor;
}

/** PageMetadata */
export interface DocumentPageMetadata {
  number: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

/** DocumentPage */
export interface DocumentPage {
  content: KnowledgeBaseDocument[];
  page: DocumentPageMetadata;
}

/** Parámetros de GET /knowledge-base/documents */
export interface DocumentFilters {
  page?: number;
  size?: number;
  search?: string;
  category?: string;
}

/** Datos del formulario de subida (multipart/form-data). */
export interface DocumentUpload {
  title: string;
  file: File;
  description?: string;
  category?: string;
}
