export type UserRole = 'HUMAN_CAPITAL' | 'COLLABORATOR';

export const ROLE_LABELS: Record<UserRole, string> = {
  HUMAN_CAPITAL: 'Capital Humano (CCHH)',
  COLLABORATOR: 'Colaborador',
};

/** Motivo de baja que exige el backend al dar de baja a un empleado (PUT /employees/{id}/deactivate). */
export type DeactivationReasonType = 'RESIGNATION' | 'TERMINATION' | 'OTHER';

export const DEACTIVATION_REASON_LABELS: Record<DeactivationReasonType, string> = {
  RESIGNATION: 'Renuncia',
  TERMINATION: 'Despido',
  OTHER: 'Otro',
};

export interface Employee {
  // Requeridos
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  // Opcionales
  phoneNumber?: string;
  position?: string;
  department?: string;
  active?: boolean;
  deactivationReasonType?: DeactivationReasonType;
  deactivationReasonDetail?: string;
  deactivatedAt?: string;
  avatarUrl?: string | null;
  /** Fecha de alta. Opcional hasta que el backend la exponga; se usa para ordenar la lista. */
  createdAt?: string;
}

export interface EmployeeCreated extends Employee {
  temporaryPassword: string;
}

export interface EmployeeRequest {
  // Requeridos
  fullName: string;
  email: string;
  // Opcionales
  phoneNumber?: string;
  position?: string;
  department?: string;
  role?: UserRole;
}

export interface EmployeeUpdateRequest {
  // Requeridos
  fullName: string;
  email: string;
  // Opcionales
  phoneNumber?: string;
  position?: string;
  department?: string;
  role?: UserRole;
}

export interface EmployeeDeactivationRequest {
  // Requeridos
  reasonType: DeactivationReasonType;
  // Opcionales
  reasonDetail?: string;
}

export interface EmployeeFilters {
  page?: number;
  size?: number;
  excludeSelf?: boolean;
}

export interface EmployeePage {
  content: Employee[];
  page: {
    number: number;
    size: number;
    totalElements: number;
    totalPages: number;
  };
}
