import { affectsRealtimeDomain, type RealtimeEvent } from './realtime-event.model';

const event = (type: RealtimeEvent['type']): RealtimeEvent => ({
  type,
  resourceId: 'resource-1',
  occurredAt: '2026-11-26T10:00:00Z',
});

describe('affectsRealtimeDomain', () => {
  it('relaciona cada aviso solo con las vistas que pueden ver el cambio', () => {
    expect(affectsRealtimeDomain(event('HR_REQUEST_APPROVED'), 'hr-requests')).toBe(true);
    expect(affectsRealtimeDomain(event('HR_REQUEST_APPROVED'), 'dashboard')).toBe(true);
    expect(affectsRealtimeDomain(event('HR_REQUEST_APPROVED'), 'knowledge-base')).toBe(false);

    expect(affectsRealtimeDomain(event('CHECKLIST_ITEM_CHANGED'), 'onboarding')).toBe(true);
    expect(affectsRealtimeDomain(event('DOCUMENT_DELETED'), 'knowledge-base')).toBe(true);
    expect(affectsRealtimeDomain(event('NOTIFICATION_READ'), 'events')).toBe(false);

    expect(affectsRealtimeDomain(event('USER_PROFILE_UPDATED'), 'profile')).toBe(true);
    expect(affectsRealtimeDomain(event('USER_PROFILE_UPDATED'), 'employees')).toBe(true);
    expect(affectsRealtimeDomain(event('USER_PROFILE_UPDATED'), 'hr-requests')).toBe(true);
    expect(affectsRealtimeDomain(event('USER_PROFILE_UPDATED'), 'notifications')).toBe(false);
  });

  it('la bandeja y la campana dependen solo de los avisos de notificaciones', () => {
    expect(affectsRealtimeDomain(event('NOTIFICATION_CREATED'), 'notifications')).toBe(true);
    expect(affectsRealtimeDomain(event('HR_REQUEST_APPROVED'), 'notifications')).toBe(false);
    expect(affectsRealtimeDomain(event('EVENT_CREATED'), 'notifications')).toBe(false);
  });

  it('la reconexión invalida todas las vistas', () => {
    expect(affectsRealtimeDomain(event('RECONNECTED'), 'dashboard')).toBe(true);
    expect(affectsRealtimeDomain(event('RECONNECTED'), 'events')).toBe(true);
    expect(affectsRealtimeDomain(event('RECONNECTED'), 'onboarding')).toBe(true);
  });
});
