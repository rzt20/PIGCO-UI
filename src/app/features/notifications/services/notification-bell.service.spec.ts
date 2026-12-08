import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError, type Observable } from 'rxjs';

import type {
  Notification,
  NotificationId,
} from '@features/notifications/models/notification.model';
import { NotificationBell } from './notification-bell.service';
import { NotificationBellSource, type NotificationBellSnapshot } from './notification-bell.source';
import { MockNotificationBellSource } from './mock-notification-bell.source';

const unread: Notification = {
  id: 'n1',
  title: 'Nueva solicitud',
  message: 'Mensaje',
  type: 'HR_REQUEST',
  read: false,
  createdAt: '2026-11-22T10:00:00Z',
};

const read: Notification = { ...unread, id: 'n2', read: true };

class FakeSource extends NotificationBellSource {
  readonly marked: NotificationId[] = [];
  readonly pendingMarks = new Map<NotificationId, Subject<void>>();
  readonly failIds = new Set<NotificationId>();

  markAllCalls = 0;
  markAllResult: Observable<void> = of(undefined);
  snapshot: NotificationBellSnapshot = {
    recent: [unread, read],
    unreadCount: 2,
    unreadIds: ['n1', 'hidden'],
  };

  load(): Observable<NotificationBellSnapshot> {
    return of(this.snapshot);
  }

  markAsRead(id: NotificationId): Observable<void> {
    this.marked.push(id);

    const pending = this.pendingMarks.get(id);
    if (pending) {
      return pending;
    }

    return this.failIds.has(id) ? throwError(() => new Error('falló')) : of(undefined);
  }

  markAllAsRead(): Observable<void> {
    this.markAllCalls += 1;
    return this.markAllResult;
  }
}

describe('NotificationBell', () => {
  let bell: NotificationBell;
  let source: FakeSource;

  beforeEach(() => {
    source = new FakeSource();
    TestBed.configureTestingModule({
      providers: [{ provide: NotificationBellSource, useValue: source }],
    });
    bell = TestBed.inject(NotificationBell);
  });

  it('carga las últimas notificaciones, el contador y los ids no leídos del origen', () => {
    bell.refresh();

    expect(bell.recent()).toEqual([unread, read]);
    expect(bell.unreadCount()).toBe(2);
    expect(bell.unreadIds()).toEqual(['n1', 'hidden']);
    expect(bell.hasUnread()).toBe(true);
  });

  it('abrevia el contador a partir de 10', () => {
    bell.unreadCount.set(12);

    expect(bell.badgeLabel()).toBe('9+');
  });

  it('marca como leída de inmediato, descuenta del contador y evita duplicados', () => {
    const pending = new Subject<void>();
    source.pendingMarks.set('n1', pending);

    bell.refresh();
    bell.markAsRead(unread);
    bell.markAsRead(unread);

    expect(source.marked).toEqual(['n1']);
    expect(bell.recent()[0]?.read).toBe(true);
    expect(bell.unreadCount()).toBe(1);
    expect(bell.unreadIds()).toEqual(['hidden']);

    pending.next();
    pending.complete();
  });

  it('revierte el cambio y expone el error si el servidor rechaza la operación', () => {
    source.failIds.add('n1');
    bell.refresh();
    bell.markAsRead(unread);

    expect(bell.recent()[0]?.read).toBe(false);
    expect(bell.unreadCount()).toBe(2);
    expect(bell.unreadIds()).toEqual(['n1', 'hidden']);
    expect(bell.hasMarkError('n1')).toBe(true);
    expect(bell.hasMarkError('n2')).toBe(false);
  });

  it('permite reintentar una notificación que falló y limpia su error', () => {
    source.failIds.add('n1');
    bell.refresh();
    bell.markAsRead(unread);

    source.failIds.delete('n1');
    bell.markAsRead(unread);

    expect(source.marked).toEqual(['n1', 'n1']);
    expect(bell.recent()[0]?.read).toBe(true);
    expect(bell.unreadCount()).toBe(1);
    expect(bell.hasMarkError('n1')).toBe(false);
  });

  it('limpia los errores individuales al recargar la campana', () => {
    source.failIds.add('n1');
    bell.refresh();
    bell.markAsRead(unread);

    bell.refresh();

    expect(bell.hasMarkError('n1')).toBe(false);
  });

  it('marca todas con una sola petición y actualiza el listado y el contador al responder', () => {
    bell.refresh();
    bell.markAllAsRead();

    expect(source.markAllCalls).toBe(1);
    expect(source.marked).toEqual([]);
    expect(bell.recent()[0]?.read).toBe(true);
    expect(bell.unreadCount()).toBe(0);
    expect(bell.unreadIds()).toEqual([]);
    expect(bell.markAllError()).toBe(false);
  });

  it('no envía peticiones si no hay notificaciones no leídas', () => {
    bell.refresh();
    bell.unreadIds.set([]);
    bell.markAllAsRead();

    expect(source.markAllCalls).toBe(0);
  });

  it('ignora nuevas acciones de marcado mientras se procesa la operación', () => {
    const pending = new Subject<void>();
    source.markAllResult = pending;

    bell.refresh();
    bell.markAllAsRead();
    bell.markAllAsRead();
    bell.markAsRead(unread);

    expect(source.markAllCalls).toBe(1);
    expect(source.marked).toEqual([]);
    expect(bell.isMarkingAll()).toBe(true);
    expect(bell.unreadCount()).toBe(2);

    pending.next();
    pending.complete();

    expect(bell.unreadCount()).toBe(0);
    expect(bell.isMarkingAll()).toBe(false);
  });

  it('mantiene el estado si falla y permite reintentar', () => {
    source.markAllResult = throwError(() => new Error('falló'));
    bell.refresh();
    bell.markAllAsRead();

    expect(source.markAllCalls).toBe(1);
    expect(bell.unreadCount()).toBe(2);
    expect(bell.unreadIds()).toEqual(['n1', 'hidden']);
    expect(bell.markAllError()).toBe(true);
    expect(bell.isMarkingAll()).toBe(false);

    source.markAllResult = of(undefined);
    bell.markAllAsRead();

    expect(source.markAllCalls).toBe(2);
    expect(bell.unreadCount()).toBe(0);
    expect(bell.markAllError()).toBe(false);
  });
});

describe('MockNotificationBellSource', () => {
  it('entrega las notificaciones de prueba de la más reciente a la más antigua', async () => {
    const source = new MockNotificationBellSource();
    const snapshot = await new Promise<NotificationBellSnapshot>((resolve) =>
      source.load(10).subscribe(resolve),
    );
    const dates = snapshot.recent.map(({ createdAt }) => Date.parse(createdAt));

    expect(dates).toEqual([...dates].sort((first, second) => second - first));
    expect(snapshot.unreadCount).toBe(snapshot.recent.filter(({ read }) => !read).length);
    expect(snapshot.unreadIds).toEqual(
      snapshot.recent.filter(({ read }) => !read).map(({ id }) => id),
    );
  });
});
