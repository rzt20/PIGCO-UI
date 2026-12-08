import type { Employee, UserRole } from '@features/employees/models/employee.model';

export type HrRequestType = 'VACATION' | 'PERMISSION';

export type HrRequestStatusType = 'PENDING' | 'APPROVED' | 'REJECTED';

export const HR_REQUEST_TYPE_LABELS: Record<HrRequestType, string> = {
  VACATION: 'Vacaciones',
  PERMISSION: 'Permiso',
};

export const HR_REQUEST_STATUS_LABELS: Record<HrRequestStatusType, string> = {
  PENDING: 'Pendiente',
  APPROVED: 'Aprobada',
  REJECTED: 'Rechazada',
};

export interface HrRequestUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  mustChangePassword: boolean;
}

export interface HrRequest {
  id: string;
  type: HrRequestType;
  status: HrRequestStatusType;
  description: string;
  /** Primer día del período solicitado (`yyyy-MM-dd`). */
  startDate: string;
  /** Último día del período solicitado, inclusive (`yyyy-MM-dd`). */
  endDate: string;
  createdAt: string;
  response?: string;
  updatedAt?: string;
  employee?: Employee;
  approvedBy?: HrRequestUser;
}

export interface HrRequestRequest {
  type: HrRequestType;
  startDate: string;
  endDate: string;
  description: string;
}

export interface HrRequestDecisionRequest {
  response?: string;
}

export interface HrRequestPageMetadata {
  number: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface HrRequestPage {
  content: HrRequest[];
  page: HrRequestPageMetadata;
}

export type SortDirection = 'ASC' | 'DESC';

export interface HrRequestFilters {
  page?: number;
  size?: number;
  type?: HrRequestType;
  status?: HrRequestStatusType;
  /** Orden por fecha de creación. Por defecto DESC (más reciente primero). */
  sortDirection?: SortDirection;
}
