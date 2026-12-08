import type { Employee } from '@features/employees/models/employee.model';

/** OnboardingStatusType del contrato OpenAPI. */
export type OnboardingStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';

/** ChecklistItemResource del contrato OpenAPI. */
export interface ChecklistItem {
  id: string;
  title: string;
  completed: boolean;
  description?: string;
  completedAt?: string;
}

/** ChecklistResource del contrato OpenAPI. */
export interface Checklist {
  id: string;
  employee: Employee;
  status: OnboardingStatus;
  items: ChecklistItem[];
  /** Fecha de creación. Opcional hasta que el backend la exponga; se usa para ordenar. */
  createdAt?: string;
}

export interface PageMetadata {
  number: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

/** ChecklistPage del contrato OpenAPI. */
export interface ChecklistPage {
  content: Checklist[];
  page: PageMetadata;
}

/** ChecklistRequest del contrato OpenAPI. */
export interface ChecklistRequest {
  employeeId: string;
}

/** ChecklistItemRequest del contrato OpenAPI. */
export interface ChecklistItemRequest {
  completed: boolean;
}

/** ChecklistItemCreateRequest del contrato OpenAPI. */
export interface ChecklistItemCreateRequest {
  title: string;
  description?: string;
}

/** Actividad lista para pintarse en la vista. */
export interface OnboardingTask {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  completedAt?: string;
}

/**
 * Modelo de vista de la página.
 *
 * El backend no persiste fecha de ingreso ni progreso: el progreso se deriva de los
 * ítems completados y el estado se toma directamente del checklist.
 */
export interface OnboardingProcess {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeEmail: string;
  position: string;
  department: string;
  status: OnboardingStatus;
  progress: number;
  tasks: OnboardingTask[];
  createdAt?: string;
  employeeAvatarUrl?: string | null;
}
