import { vi } from 'vitest';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, Subject, throwError, type Observable } from 'rxjs';

import type {
  Notification,
  NotificationId,
} from '@features/notifications/models/notification.model';
import {
  NotificationBellSource,
  type NotificationBellSnapshot,
} from '@features/notifications/services/notification-bell.source';
import { RealtimeService } from '@core/realtime/realtime.service';
import type { RealtimeEvent } from '@core/realtime/realtime-event.model';
import { NotificationBell } from './notification-bell';

const NOTIFICATIONS: Notification[] = [
  {
    id: 'newest',
    title: 'Solicitud aprobada',
    message: 'Tu solicitud de VACATION fue aprobada.',
    type: 'HR_REQUEST',
    read: false,
    createdAt: '2026-11-22T10:00:00Z',
  },
  {
    id: 'older',
    title: 'Posada navideña',
    message: 'Fuiste invitado al evento.',
    type: 'EVENT',
    read: true,
    createdAt: '2026-11-20T10:00:00Z',
  },
];

const SNAPSHOT: NotificationBellSnapshot = {
  recent: NOTIFICATIONS,
  unreadCount: 2,
  unreadIds: ['newest', 'hidden'],
};

class FakeSource extends NotificationBellSource {
  readonly marked: NotificationId[] = [];
  readonly failIds = new Set<NotificationId>();
  readonly pendingMarks = new Map<NotificationId, Subject<void>>();

  markAllCalls = 0;
  markAllResult: Observable<void> = of(undefined);
  loadResult: Observable<NotificationBellSnapshot> = of(SNAPSHOT);

  load(): Observable<NotificationBellSnapshot> {
    return this.loadResult;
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

describe('NotificationBell (encabezado)', () => {
  let fixture: ComponentFixture<NotificationBell>;
  let element: HTMLElement;
  let source: FakeSource;
  let realtimeEvents: Subject<RealtimeEvent>;

  const toggle = (): HTMLButtonElement =>
    element.querySelector<HTMLButtonElement>('button[aria-haspopup]') as HTMLButtonElement;

  const findButton = (text: string): HTMLButtonElement | undefined =>
    Array.from(element.querySelectorAll('button')).find((button) =>
      button.textContent?.includes(text),
    );

  const setup = async (fake: FakeSource = new FakeSource()): Promise<void> => {
    source = fake;
    realtimeEvents = new Subject<RealtimeEvent>();
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [NotificationBell],
      providers: [
        provideRouter([]),
        { provide: NotificationBellSource, useValue: source },
        { provide: RealtimeService, useValue: { events$: realtimeEvents.asObservable() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(NotificationBell);
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  };

  beforeEach(async () => {
    await setup();
  });

  it('muestra el número de notificaciones sin leer sobre la campana', () => {
    expect(element.querySelector('.bell-badge')?.textContent?.trim()).toBe('2');
    expect(toggle().getAttribute('aria-label')).toBe('Notificaciones, 2 sin leer');
  });

  it('despliega las notificaciones con la más reciente primero y distingue las no leídas', async () => {
    toggle().click();
    await fixture.whenStable();

    const titles = Array.from(element.querySelectorAll('.bell-item-title')).map((title) =>
      title.textContent?.trim(),
    );

    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(titles).toEqual(['Solicitud aprobada', 'Posada navideña']);
    expect(element.textContent).toContain('Tu solicitud de vacaciones fue aprobada.');
    expect(element.querySelectorAll('.bell-item.is-unread')).toHaveLength(1);
    expect(element.querySelector('a[href="/notifications"]')).not.toBeNull();
  });

  it('muestra los textos traducidos y una etiqueta honesta para abrir', async () => {
    const english = new FakeSource();
    english.loadResult = of({
      recent: [
        {
          id: 'en',
          title: 'New Human Capital (CCHH) request',
          message: 'Your VACATION request was approved.',
          type: 'HR_REQUEST',
          read: false,
          createdAt: '2026-11-22T10:00:00Z',
        },
      ],
      unreadCount: 1,
      unreadIds: ['en'],
    });
    await setup(english);

    toggle().click();
    await fixture.whenStable();

    expect(element.querySelector('.bell-item-title')?.textContent?.trim()).toBe(
      'Nueva solicitud de Capital Humano (CCHH)',
    );
    expect(element.textContent).toContain('Tu solicitud de vacaciones fue aprobada.');
    expect(element.querySelector<HTMLButtonElement>('.bell-item')?.getAttribute('aria-label')).toBe(
      'Ver solicitudes de Capital Humano (CCHH)',
    );
  });

  it('abre y cierra el panel con la campana y con Escape', async () => {
    toggle().click();
    await fixture.whenStable();
    expect(element.querySelector('.bell-panel')).not.toBeNull();

    toggle().click();
    await fixture.whenStable();
    expect(element.querySelector('.bell-panel')).toBeNull();

    toggle().click();
    await fixture.whenStable();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();

    expect(element.querySelector('.bell-panel')).toBeNull();
  });

  it('al abrir una notificación la marca como leída y navega a su módulo', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    toggle().click();
    await fixture.whenStable();
    element.querySelector<HTMLButtonElement>('.bell-item')?.click();
    await fixture.whenStable();

    expect(source.marked).toEqual(['newest']);
    expect(navigate).toHaveBeenCalledWith('/hr-requests');
    expect(element.querySelector('.bell-panel')).toBeNull();
    expect(element.querySelector('.bell-badge')?.textContent?.trim()).toBe('1');
  });

  it('marca una sola como leída sin navegar ni cerrar el panel', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    toggle().click();
    await fixture.whenStable();

    const markButton = element.querySelector<HTMLButtonElement>(
      '.bell-mark-one',
    ) as HTMLButtonElement;
    expect(markButton.getAttribute('aria-label')).toBe('Marcar "Solicitud aprobada" como leída');

    markButton.click();
    await fixture.whenStable();

    expect(source.marked).toEqual(['newest']);
    expect(navigate).not.toHaveBeenCalled();
    expect(element.querySelector('.bell-panel')).not.toBeNull();
    expect(element.querySelector('.bell-badge')?.textContent?.trim()).toBe('1');
    expect(element.querySelectorAll('.bell-item.is-unread')).toHaveLength(0);
    expect(element.querySelector('.bell-mark-one')).toBeNull();
  });

  it('muestra el error al marcar una y permite reintentar sin cerrar el panel', async () => {
    source.failIds.add('newest');
    await setup(source);

    toggle().click();
    await fixture.whenStable();

    element.querySelector<HTMLButtonElement>('.bell-mark-one')?.click();
    await fixture.whenStable();

    expect(element.textContent).toContain('No se pudo marcar como leída.');
    expect(element.querySelector('.bell-badge')?.textContent?.trim()).toBe('2');
    expect(element.querySelector('.bell-panel')).not.toBeNull();

    source.failIds.delete('newest');
    findButton('Reintentar')?.click();
    await fixture.whenStable();

    expect(source.marked).toEqual(['newest', 'newest']);
    expect(element.querySelector('.bell-badge')?.textContent?.trim()).toBe('1');
    expect(element.textContent).not.toContain('No se pudo marcar como leída.');
  });

  it('marca todas como leídas, actualiza el listado y el badge sin cerrar el panel', async () => {
    toggle().click();
    await fixture.whenStable();

    findButton('Marcar todas como leídas')?.click();
    await fixture.whenStable();

    expect(source.markAllCalls).toBe(1);
    expect(source.marked).toEqual([]);
    expect(element.querySelectorAll('.bell-item.is-unread')).toHaveLength(0);
    expect(element.querySelector('.bell-badge')).toBeNull();
    expect(element.querySelector('.bell-panel')).not.toBeNull();
    expect(findButton('Marcar todas como leídas')).toBeUndefined();
  });

  it('evita peticiones duplicadas mientras marca todas como leídas', async () => {
    const pending = new Subject<void>();
    source.markAllResult = pending;
    await setup(source);

    toggle().click();
    await fixture.whenStable();

    findButton('Marcar todas como leídas')?.click();
    await fixture.whenStable();

    const button = findButton('Marcando...') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');

    button.click();
    await fixture.whenStable();
    expect(source.markAllCalls).toBe(1);

    pending.next();
    pending.complete();
    await fixture.whenStable();

    expect(element.querySelector('.bell-badge')).toBeNull();
  });

  it('muestra el error de marcado masivo y permite reintentar', async () => {
    source.markAllResult = throwError(() => new Error('falló'));
    await setup(source);

    toggle().click();
    await fixture.whenStable();
    findButton('Marcar todas como leídas')?.click();
    await fixture.whenStable();

    expect(element.textContent).toContain('No se pudieron marcar todas como leídas.');
    expect(element.querySelector('.bell-badge')?.textContent?.trim()).toBe('2');

    source.markAllResult = of(undefined);
    findButton('Reintentar')?.click();
    await fixture.whenStable();

    expect(source.markAllCalls).toBe(2);
    expect(element.querySelector('.bell-badge')).toBeNull();
    expect(element.querySelector('.bell-action-error')).toBeNull();
  });

  it('muestra el estado de carga', async () => {
    source.loadResult = new Subject<NotificationBellSnapshot>();
    await setup(source);

    toggle().click();
    await fixture.whenStable();

    expect(element.textContent).toContain('Cargando notificaciones...');
  });

  it('muestra el estado vacío y no ofrece marcar todas', async () => {
    source.loadResult = of({ recent: [], unreadCount: 0, unreadIds: [] });
    await setup(source);

    toggle().click();
    await fixture.whenStable();

    expect(element.textContent).toContain('No tienes notificaciones por ahora.');
    expect(findButton('Marcar todas como leídas')).toBeUndefined();
  });

  it('muestra el error de carga y permite reintentar', async () => {
    source.loadResult = throwError(() => new Error('falló'));
    await setup(source);

    toggle().click();
    await fixture.whenStable();

    expect(element.textContent).toContain('No se pudieron cargar las notificaciones.');

    source.loadResult = of(SNAPSHOT);
    findButton('Reintentar')?.click();
    await fixture.whenStable();

    expect(element.querySelectorAll('.bell-item')).toHaveLength(2);
    expect(element.querySelector('.bell-badge')?.textContent?.trim()).toBe('2');
  });

  it('se cierra al hacer clic fuera del panel', async () => {
    toggle().click();
    await fixture.whenStable();

    document.body.click();
    await fixture.whenStable();

    expect(element.querySelector('.bell-panel')).toBeNull();
  });

  it('refresca la campana al llegar un aviso de notificaciones y deja de hacerlo al destruirla', async () => {
    const fake = new FakeSource();
    const load = vi.spyOn(fake, 'load');
    await setup(fake);
    load.mockClear();

    realtimeEvents.next({
      type: 'NOTIFICATION_READ',
      resourceId: 'newest',
      occurredAt: '2026-11-26T10:00:00Z',
    });
    await fixture.whenStable();
    expect(load).toHaveBeenCalledTimes(1);

    fixture.destroy();
    realtimeEvents.next({
      type: 'NOTIFICATIONS_READ_ALL',
      resourceId: null,
      occurredAt: '2026-11-26T10:01:00Z',
    });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('ignora avisos de módulos que no afectan a las notificaciones', async () => {
    const fake = new FakeSource();
    const load = vi.spyOn(fake, 'load');
    await setup(fake);
    load.mockClear();

    realtimeEvents.next({
      type: 'DOCUMENT_CREATED',
      resourceId: 'document-1',
      occurredAt: '2026-11-26T10:00:00Z',
    });
    await fixture.whenStable();

    expect(load).not.toHaveBeenCalled();
  });
});
