export type NotificationType = 'HR_REQUEST' | 'EVENT';

/** Identificador UUID de una notificación. */
export type NotificationId = string;

export interface Notification {
  id: NotificationId;
  title: string;
  message: string;
  type: NotificationType;
  read: boolean;
  createdAt: string;
  /** UUID del recurso relacionado: solicitud de Capital Humano (CCHH) (HR_REQUEST) o evento (EVENT). */
  referenceId?: string | null;
}

export interface NotificationPageMetadata {
  number: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface NotificationPage {
  content: Notification[];
  page: NotificationPageMetadata;
}

export interface NotificationFilters {
  page?: number;
  size?: number;
}
