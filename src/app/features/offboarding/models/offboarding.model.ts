import type { Employee } from '@features/employees/models/employee.model';

/** OffboardingStatusType del contrato OpenAPI. */
export type OffboardingStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';

/** OffboardingStepType del contrato OpenAPI: pasos fijos, siempre los mismos 5 por checklist. */
export type OffboardingStepType =
  | 'MOTIVE_DOCUMENTATION'
  | 'ASSET_RETURN_ACCESS_REVOCATION'
  | 'SETTLEMENT_PAYMENT'
  | 'IMSS_DEREGISTRATION'
  | 'FILE_CLOSURE';

/** OffboardingChecklistItemResource del contrato OpenAPI. */
export interface OffboardingChecklistItem {
  id: string;
  step: OffboardingStepType;
  title: string;
  completed: boolean;
  description?: string;
  completedAt?: string;
}

/** OffboardingChecklistResource del contrato OpenAPI. */
export interface OffboardingChecklist {
  id: string;
  employee: Employee;
  status: OffboardingStatus;
  createdAt: string;
  items: OffboardingChecklistItem[];
}

export interface PageMetadata {
  number: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

/** OffboardingChecklistPage del contrato OpenAPI. */
export interface OffboardingChecklistPage {
  content: OffboardingChecklist[];
  page: PageMetadata;
}

/** OffboardingChecklistItemRequest del contrato OpenAPI. */
export interface OffboardingChecklistItemRequest {
  completed: boolean;
}

/** Caso listo para pintarse en la vista; se deriva del checklist y del empleado dado de baja. */
export interface OffboardingCase {
  id: string;
  employeeName: string;
  employeeEmail: string;
  position: string;
  department: string;
  status: OffboardingStatus;
  progress: number;
  items: OffboardingChecklistItem[];
  createdAt: string;
  employeeAvatarUrl?: string | null;
  reasonType?: Employee['deactivationReasonType'];
  reasonDetail?: string;
}
