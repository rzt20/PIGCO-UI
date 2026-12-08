import type { UserRole } from '@features/employees/models/employee.model';

export interface EventUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  mustChangePassword: boolean;
}

export interface PigcoEvent {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  createdBy: EventUser;
  description?: string | null;
  location?: string | null;
  meetingUrl?: string | null;
  /** IDs (UUID) de los empleados invitados. */
  participantIds?: string[];
}

export interface EventRequest {
  title: string;
  startDate: string;
  endDate: string;
  description?: string | null;
  location?: string | null;
  meetingUrl?: string | null;
  /** IDs (UUID) de empleados. En PUT, si se envía, reemplaza la lista completa. */
  participantIds?: string[] | null;
}

export interface EventPageMetadata {
  number: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface EventPage {
  content: PigcoEvent[];
  page: EventPageMetadata;
}

export interface EventFilters {
  page?: number;
  size?: number;
  startDate?: string;
  endDate?: string;
}

export type EventTimeStatus = 'UPCOMING' | 'ONGOING' | 'FINISHED';

export const EVENT_TIME_STATUS_LABELS: Record<EventTimeStatus, string> = {
  UPCOMING: 'Próximo',
  ONGOING: 'En curso',
  FINISHED: 'Finalizado',
};
