import type { Notification } from './models/notification.model';
import {
  formatNotificationMessage,
  formatNotificationTitle,
  formatRelativeTime,
  notificationMessage,
  notificationTitle,
} from './notification.utils';

describe('notification.utils', () => {
  it('describe el tiempo transcurrido en español', () => {
    const now = Date.parse('2026-11-22T12:00:00Z');

    expect(formatRelativeTime('2026-11-22T11:59:30Z', now)).toBe('hace un momento');
    expect(formatRelativeTime('2026-11-22T11:55:00Z', now)).toBe('hace 5 minutos');
    expect(formatRelativeTime('2026-11-22T09:00:00Z', now)).toBe('hace 3 horas');
    expect(formatRelativeTime('2026-11-21T12:00:00Z', now)).toBe('ayer');
  });

  it('traduce el tipo de solicitud que el backend envía como enum', () => {
    expect(formatNotificationMessage('Tu solicitud de VACATION fue aprobada.')).toBe(
      'Tu solicitud de vacaciones fue aprobada.',
    );
  });

  it('traduce los textos que el backend envía en inglés', () => {
    expect(formatNotificationTitle('New Human Capital (CCHH) request')).toBe(
      'Nueva solicitud de Capital Humano (CCHH)',
    );
    expect(formatNotificationMessage('Your PERMISSION request was approved.')).toBe(
      'Tu solicitud de permiso fue aprobada.',
    );
  });

  it('compone el título y el mensaje listos para pintar desde la notificación', () => {
    const notification: Notification = {
      id: 'n1',
      title: 'New Human Capital (CCHH) request',
      message: 'Your VACATION request was approved.',
      type: 'HR_REQUEST',
      read: false,
      createdAt: '2026-11-22T10:00:00Z',
    };

    expect(notificationTitle(notification)).toBe('Nueva solicitud de Capital Humano (CCHH)');
    expect(notificationMessage(notification)).toBe('Tu solicitud de vacaciones fue aprobada.');
  });
});
