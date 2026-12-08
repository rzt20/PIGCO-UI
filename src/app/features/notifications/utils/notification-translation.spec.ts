import { HR_REQUEST_TYPE_LABELS } from '@features/hr-requests/models/hr-request.model';
import {
  translateNotificationMessage,
  translateNotificationTitle,
} from './notification-translation';

describe('notification translation', () => {
  it('traduce el título y el mensaje de una solicitud creada', () => {
    expect(translateNotificationTitle('New Human Capital (CCHH) request')).toBe(
      'Nueva solicitud de Capital Humano (CCHH)',
    );
    expect(translateNotificationMessage('Carlos Méndez submitted a VACATION request.')).toBe(
      'Carlos Méndez envió una solicitud de vacaciones.',
    );
  });

  it('traduce las decisiones aprobada y rechazada', () => {
    expect(translateNotificationTitle('Request approved')).toBe('Solicitud aprobada');
    expect(translateNotificationMessage('Your PERMISSION request was approved.')).toBe(
      'Tu solicitud de permiso fue aprobada.',
    );

    expect(translateNotificationTitle('Request rejected')).toBe('Solicitud rechazada');
    expect(translateNotificationMessage('Your VACATION request was rejected.')).toBe(
      'Tu solicitud de vacaciones fue rechazada.',
    );
  });

  it('usa los nombres de la página de solicitudes para todos los tipos', () => {
    for (const [type, label] of Object.entries(HR_REQUEST_TYPE_LABELS)) {
      expect(translateNotificationMessage(`Carlos submitted a ${type} request.`)).toBe(
        `Carlos envió una solicitud de ${label.toLowerCase()}.`,
      );
    }
  });

  it('traduce las notificaciones de evento', () => {
    expect(translateNotificationTitle('New event: Posada navideña')).toBe(
      'Nuevo evento: Posada navideña',
    );
    expect(
      translateNotificationMessage('You have been invited to the event "Posada navideña".'),
    ).toBe('Has sido invitado al evento "Posada navideña".');

    expect(translateNotificationTitle('Evento actualizado: Posada navideña')).toBe(
      'Evento actualizado: Posada navideña',
    );
    expect(
      translateNotificationMessage(
        'El evento "Posada navideña" cambió: el nuevo horario es 20/12/2026 a las 18:00 y el nuevo lugar es "Sala 2".',
      ),
    ).toBe(
      'El evento "Posada navideña" cambió: el nuevo horario es 20/12/2026 a las 18:00 y el nuevo lugar es "Sala 2".',
    );
  });

  it('actualiza la terminología de textos antiguos en español', () => {
    expect(translateNotificationTitle('Nueva solicitud de RRHH')).toBe(
      'Nueva solicitud de Capital Humano (CCHH)',
    );
    expect(
      translateNotificationMessage(
        'Tu solicitud de vacaciones ha sido aprobada por Recursos Humanos.',
      ),
    ).toBe('Tu solicitud de vacaciones ha sido aprobada por Capital Humano (CCHH).');
  });

  it('deja intacto un texto desconocido', () => {
    expect(translateNotificationTitle('Aviso personalizado')).toBe('Aviso personalizado');
    expect(translateNotificationMessage('Mensaje personalizado.')).toBe('Mensaje personalizado.');
  });
});
