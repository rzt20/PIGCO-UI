/** Tipos de aviso enviados por el backend (debe coincidir con `RealtimeEventType` en Java). */
export type ServerRealtimeEventType =
  | 'HR_REQUEST_CREATED'
  | 'HR_REQUEST_APPROVED'
  | 'HR_REQUEST_REJECTED'
  | 'NOTIFICATION_CREATED'
  | 'NOTIFICATION_READ'
  | 'NOTIFICATIONS_READ_ALL'
  | 'EVENT_CREATED'
  | 'EVENT_UPDATED'
  | 'EVENT_DELETED'
  | 'DOCUMENT_CREATED'
  | 'DOCUMENT_DELETED'
  | 'CHECKLIST_CREATED'
  | 'CHECKLIST_ITEM_CHANGED'
  | 'USER_PROFILE_UPDATED';

/**
 * Avisos del backend más `RECONNECTED`, que se emite localmente al recuperar la
 * conexión para que las vistas recarguen lo que pudo cambiar mientras estaba caída.
 */
export type RealtimeEventType = ServerRealtimeEventType | 'RECONNECTED';

export interface RealtimeEvent {
  type: RealtimeEventType;
  resourceId: string | null;
  occurredAt: string;
}

export type RealtimeDomain =
  | 'hr-requests'
  | 'notifications'
  | 'events'
  | 'knowledge-base'
  | 'onboarding'
  | 'dashboard'
  | 'employees'
  | 'profile';

const ALL_DOMAINS: readonly RealtimeDomain[] = [
  'hr-requests',
  'notifications',
  'events',
  'knowledge-base',
  'onboarding',
  'dashboard',
  'employees',
  'profile',
];

/**
 * Vistas que cada aviso invalida. La campana y la bandeja dependen solo de los
 * avisos `NOTIFICATION_*`: el backend emite `NOTIFICATION_CREATED` a cada
 * destinatario, así que no hace falta acoplarlas a los avisos de cada módulo.
 */
const EVENT_DOMAINS: Record<RealtimeEventType, readonly RealtimeDomain[]> = {
  HR_REQUEST_CREATED: ['hr-requests', 'dashboard'],
  HR_REQUEST_APPROVED: ['hr-requests', 'dashboard'],
  HR_REQUEST_REJECTED: ['hr-requests', 'dashboard'],
  NOTIFICATION_CREATED: ['notifications'],
  NOTIFICATION_READ: ['notifications'],
  NOTIFICATIONS_READ_ALL: ['notifications'],
  EVENT_CREATED: ['events', 'dashboard'],
  EVENT_UPDATED: ['events', 'dashboard'],
  EVENT_DELETED: ['events', 'dashboard'],
  DOCUMENT_CREATED: ['knowledge-base'],
  DOCUMENT_DELETED: ['knowledge-base'],
  CHECKLIST_CREATED: ['onboarding', 'dashboard'],
  CHECKLIST_ITEM_CHANGED: ['onboarding', 'dashboard'],
  // Nombre o foto de un usuario: la propia sesión (otros navegadores) y las listas donde aparece.
  USER_PROFILE_UPDATED: ['profile', 'employees', 'hr-requests', 'onboarding'],
  RECONNECTED: ALL_DOMAINS,
};

/** Indica si un aviso debe provocar la recarga de una vista. */
export function affectsRealtimeDomain(event: RealtimeEvent, domain: RealtimeDomain): boolean {
  return EVENT_DOMAINS[event.type]?.includes(domain) ?? false;
}
