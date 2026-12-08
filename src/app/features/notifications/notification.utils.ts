import {
  HR_REQUEST_TYPE_LABELS,
  type HrRequestType,
} from '@features/hr-requests/models/hr-request.model';
import type { Notification, NotificationType } from './models/notification.model';
import { LOCALE } from '@shared/utils';
import {
  translateNotificationMessage,
  translateNotificationTitle,
} from './utils/notification-translation';

/** El backend incluye el tipo de solicitud como enum sin traducir en el mensaje. */
const REQUEST_TYPE_IN_MESSAGE = /\b(VACATION|PERMISSION)\b/g;

/** El backend guarda los textos en inglés o con terminología antigua; la vista los muestra en español. */
export function formatNotificationTitle(title: string): string {
  return translateNotificationTitle(title);
}

/** Traduce el mensaje y los enums de tipo que puedan quedar sin traducir. */
export function formatNotificationMessage(message: string): string {
  return translateNotificationMessage(message).replace(REQUEST_TYPE_IN_MESSAGE, (type) =>
    HR_REQUEST_TYPE_LABELS[type as HrRequestType].toLowerCase(),
  );
}

/** Texto listo para pintar: traducido y con la terminología vigente. */
export function notificationTitle(notification: Notification): string {
  return formatNotificationTitle(notification.title);
}

/** Mensaje listo para pintar: traducido y con los enums del backend en español. */
export function notificationMessage(notification: Notification): string {
  return formatNotificationMessage(notification.message);
}

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  HR_REQUEST: 'Solicitud de Capital Humano (CCHH)',
  EVENT: 'Evento',
};

export const NOTIFICATION_TYPE_ICONS: Record<NotificationType, string> = {
  HR_REQUEST: 'bi-person-workspace',
  EVENT: 'bi-calendar-event',
};

/** Módulo donde se consulta el recurso al que hace referencia cada tipo de notificación. */
export const NOTIFICATION_REFERENCE_ROUTES: Record<NotificationType, string> = {
  HR_REQUEST: '/hr-requests',
  EVENT: '/events',
};

export const NOTIFICATION_MODULE_LABELS: Record<NotificationType, string> = {
  HR_REQUEST: 'solicitudes de Capital Humano (CCHH)',
  EVENT: 'eventos',
};

export const NOTIFICATION_REFERENCE_LABELS: Record<NotificationType, string> = {
  HR_REQUEST: 'Ir a la solicitud',
  EVENT: 'Ir al evento',
};

/** Etiqueta honesta de la acción principal: abre el módulo, no el recurso concreto. */
export function notificationOpenLabel(notification: Notification): string {
  return `Ver ${NOTIFICATION_MODULE_LABELS[notification.type]}`;
}

const RELATIVE_TIME = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' });

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
];

/** "hace 5 minutos", "hace 2 horas", "ayer"... A partir de una semana muestra la fecha. */
export function formatRelativeTime(value: string, now: number = Date.now()): string {
  const seconds = Math.round((Date.parse(value) - now) / 1000);
  const absolute = Math.abs(seconds);

  if (absolute < 60) {
    return 'hace un momento';
  }

  if (absolute >= 7 * 86_400) {
    return new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium' }).format(new Date(value));
  }

  const [unit, size] = RELATIVE_UNITS.find(([, unitSeconds]) => absolute >= unitSeconds) ?? [
    'minute',
    60,
  ];

  return RELATIVE_TIME.format(Math.round(seconds / size), unit);
}
