import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import type { Observable } from 'rxjs';
import type {
  Notification,
  NotificationFilters,
  NotificationPage,
} from '@features/notifications/models/notification.model';
import { NotificationsService } from '@features/notifications/services/notifications.service';
import { Notifications } from './notifications';

const NOTIFICATIONS: Notification[] = [
  {
    id: 'n-3',
    title: 'Nuevo evento: Posada navideña',
    message: 'Has sido invitado al evento "Posada navideña".',
    type: 'EVENT',
    read: false,
    createdAt: '2026-11-14T18:00:00Z',
    referenceId: 'e-1',
  },
  {
    id: 'n-2',
    title: 'Solicitud aprobada',
    message: 'Tu solicitud de VACATION fue aprobada.',
    type: 'HR_REQUEST',
    read: true,
    createdAt: '2026-11-13T18:00:00Z',
  },
  {
    id: 'n-1',
    title: 'Solicitud rechazada',
    message: 'Tu solicitud de PERMISSION fue rechazada.',
    type: 'HR_REQUEST',
    read: false,
    createdAt: '2026-11-12T18:00:00Z',
  },
];

class FakeNotificationsService {
  readonly requested: NotificationFilters[] = [];
  readonly marked: string[] = [];
  failLoad = false;
  failMark = false;
  failMarkAll = false;
  markAllCalls = 0;
  /** Si se asigna, markAsRead no responde hasta que este Subject emita. */
  pendingMark: Subject<void> | null = null;

  constructor(private readonly items: Notification[]) {}

  getNotifications(filters: NotificationFilters = {}): Observable<NotificationPage> {
    this.requested.push(filters);

    if (this.failLoad) {
      return throwError(() => new HttpErrorResponse({ status: 500 }));
    }

    const size = filters.size ?? 10;
    const page = filters.page ?? 0;

    return of({
      content: this.items.slice(page * size, page * size + size),
      page: {
        number: page,
        size,
        totalElements: this.items.length,
        totalPages: Math.ceil(this.items.length / size),
      },
    });
  }

  markAsRead(notificationId: string): Observable<void> {
    if (this.failMark) {
      return throwError(() => new HttpErrorResponse({ status: 404 }));
    }

    this.marked.push(notificationId);

    return this.pendingMark ?? of(undefined);
  }

  markAllAsRead(): Observable<void> {
    this.markAllCalls += 1;

    return this.failMarkAll
      ? throwError(() => new HttpErrorResponse({ status: 500 }))
      : of(undefined);
  }
}

function findButton(element: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(element.querySelectorAll('button')).find((button) =>
    button.textContent?.includes(text),
  );
}

describe('Notifications', () => {
  let fixture: ComponentFixture<Notifications>;
  let element: HTMLElement;
  let fake: FakeNotificationsService;

  const setup = async (items: Notification[] = NOTIFICATIONS): Promise<void> => {
    fake = new FakeNotificationsService(items);

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Notifications],
      providers: [provideRouter([]), { provide: NotificationsService, useValue: fake }],
    }).compileComponents();

    fixture = TestBed.createComponent(Notifications);
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  };

  it('should create', async () => {
    await setup();

    expect(fixture.componentInstance).toBeTruthy();
  });

  it('lista las notificaciones del backend en el orden recibido', async () => {
    await setup();

    const titles = Array.from(element.querySelectorAll('article h6')).map((title) =>
      title.textContent?.trim(),
    );

    expect(titles).toEqual([
      'Nuevo evento: Posada navideña',
      'Solicitud aprobada',
      'Solicitud rechazada',
    ]);
    expect(fake.requested[0]).toEqual({ page: 0, size: 10 });
  });

  it('muestra el tipo y diferencia las leídas de las no leídas', async () => {
    await setup();

    expect(element.textContent).toContain('Evento');
    expect(element.textContent).toContain('Solicitud de Capital Humano (CCHH)');
    expect(element.querySelectorAll('article.border-primary')).toHaveLength(2);
    expect(element.textContent).toContain('No leída');
    expect(element.textContent).toContain('Leída');
  });

  it('traduce el tipo de solicitud en los mensajes del listado', async () => {
    await setup();

    expect(element.textContent).toContain('Tu solicitud de vacaciones fue aprobada.');
    expect(element.textContent).toContain('Tu solicitud de permiso fue rechazada.');
    expect(element.textContent).not.toContain('VACATION');
    expect(element.textContent).not.toContain('PERMISSION');
  });

  it('traduce el tipo de solicitud en el mensaje del detalle', async () => {
    await setup([NOTIFICATIONS[2] as Notification]);

    findButton(element, 'Ver detalle')?.click();
    await fixture.whenStable();

    const modal = element.querySelector('.modal.show');

    expect(modal?.textContent).toContain('Tu solicitud de permiso fue rechazada.');
    expect(modal?.textContent).not.toContain('PERMISSION');
  });

  it('muestra en español los textos que el backend envía en inglés', async () => {
    await setup([
      {
        id: 'n-en',
        title: 'New Human Capital (CCHH) request',
        message: 'Carlos Méndez submitted a VACATION request.',
        type: 'HR_REQUEST',
        read: false,
        createdAt: '2026-11-14T18:00:00Z',
        referenceId: 'r-en',
      },
      {
        id: 'n-en-decision',
        title: 'Request approved',
        message: 'Your PERMISSION request was approved.',
        type: 'HR_REQUEST',
        read: true,
        createdAt: '2026-11-13T18:00:00Z',
      },
    ]);

    const titles = Array.from(element.querySelectorAll('article h6')).map((title) =>
      title.textContent?.trim(),
    );

    expect(titles).toEqual(['Nueva solicitud de Capital Humano (CCHH)', 'Solicitud aprobada']);
    expect(element.textContent).toContain('Carlos Méndez envió una solicitud de vacaciones.');
    expect(element.textContent).toContain('Tu solicitud de permiso fue aprobada.');
    expect(element.textContent).not.toContain('submitted a VACATION request');
  });

  it('no ofrece filtros por estado y muestra todas las notificaciones de la página', async () => {
    await setup();

    expect(element.querySelector('[aria-label="Filtrar notificaciones"]')).toBeNull();
    expect(findButton(element, 'Todas')).toBeUndefined();
    expect(findButton(element, 'No leídas')).toBeUndefined();
    expect(element.querySelectorAll('article')).toHaveLength(3);
    expect(fake.requested).toEqual([{ page: 0, size: 10 }]);
  });

  it('muestra el estado vacío general cuando no hay notificaciones', async () => {
    await setup([]);

    expect(element.textContent).toContain('No hay notificaciones disponibles.');
    expect(element.textContent).not.toContain('en otras páginas');
    expect(element.querySelectorAll('article')).toHaveLength(0);
  });

  it('muestra el error de carga y permite reintentar', async () => {
    fake = new FakeNotificationsService(NOTIFICATIONS);
    fake.failLoad = true;

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [Notifications],
      providers: [provideRouter([]), { provide: NotificationsService, useValue: fake }],
    }).compileComponents();
    fixture = TestBed.createComponent(Notifications);
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();

    expect(element.textContent).toContain('No se pudieron cargar las notificaciones.');

    fake.failLoad = false;
    findButton(element, 'Reintentar')?.click();
    await fixture.whenStable();

    expect(element.querySelectorAll('article')).toHaveLength(3);
  });

  it('marca una notificación como leída desde la lista', async () => {
    await setup();

    findButton(element, 'Marcar como leída')?.click();
    await fixture.whenStable();

    expect(fake.marked).toEqual(['n-3']);
    expect(element.textContent).toContain('se marcó como leída correctamente');
    expect(element.querySelectorAll('article.border-primary')).toHaveLength(1);
  });

  it('marca todas como leídas desde el resumen y actualiza la lista', async () => {
    await setup();

    findButton(element, 'Marcar todas como leídas')?.click();
    await fixture.whenStable();

    expect(fake.markAllCalls).toBe(1);
    expect(element.querySelectorAll('article.border-primary')).toHaveLength(0);
    expect(element.textContent).toContain('Todas tus notificaciones se marcaron como leídas.');
    expect(findButton(element, 'Marcar todas como leídas')).toBeUndefined();
  });

  it('muestra el error si falla el marcado masivo', async () => {
    await setup();
    fake.failMarkAll = true;

    findButton(element, 'Marcar todas como leídas')?.click();
    await fixture.whenStable();

    expect(element.textContent).toContain('No se pudieron marcar todas como leídas.');
    expect(element.querySelectorAll('article.border-primary')).toHaveLength(2);
  });

  it('abre el detalle en un modal y marca como leída desde ahí', async () => {
    await setup();

    findButton(element, 'Ver detalle')?.click();
    await fixture.whenStable();

    const modal = element.querySelector('.modal.show');

    expect(modal).not.toBeNull();
    expect(modal?.textContent).toContain('Has sido invitado al evento "Posada navideña".');

    (modal?.querySelector('.btn-primary') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(fake.marked).toEqual(['n-3']);
    expect(element.querySelector('.modal.show')?.textContent).toContain('Leída');
    expect(element.querySelector('.modal.show .btn-primary')).toBeNull();

    findButton(element, 'Cerrar')?.click();
    await fixture.whenStable();

    expect(element.querySelector('.modal.show')).toBeNull();
  });

  it('ofrece ir al evento desde el detalle cuando hay referenceId', async () => {
    await setup();

    findButton(element, 'Ver detalle')?.click();
    await fixture.whenStable();

    const link = element.querySelector<HTMLAnchorElement>('.modal.show .modal-footer a');

    expect(link?.textContent).toContain('Ir al evento');
    expect(link?.getAttribute('href')).toBe('/events');
  });

  it('ofrece ir a la solicitud en notificaciones de Capital Humano (CCHH) con referenceId', async () => {
    await setup([
      {
        id: 'n-9',
        title: 'Solicitud aprobada',
        message: 'Tu solicitud de VACATION fue aprobada.',
        type: 'HR_REQUEST',
        read: true,
        createdAt: '2026-11-13T18:00:00Z',
        referenceId: 'r-1',
      },
    ]);

    findButton(element, 'Ver detalle')?.click();
    await fixture.whenStable();

    const link = element.querySelector<HTMLAnchorElement>('.modal.show .modal-footer a');

    expect(link?.textContent).toContain('Ir a la solicitud');
    expect(link?.getAttribute('href')).toBe('/hr-requests');
  });

  it('marca como leída al navegar al recurso desde el detalle', async () => {
    await setup();

    findButton(element, 'Ver detalle')?.click();
    await fixture.whenStable();

    const component = fixture.componentInstance as unknown as {
      openReference: (notification: Notification) => void;
    };
    component.openReference(NOTIFICATIONS[0] as Notification);
    await fixture.whenStable();

    expect(fake.marked).toEqual(['n-3']);
    expect(element.querySelector('.modal.show')).toBeNull();
  });

  it('no muestra el enlace al recurso si la notificación no tiene referenceId', async () => {
    await setup([NOTIFICATIONS[1] as Notification]);

    findButton(element, 'Ver detalle')?.click();
    await fixture.whenStable();

    expect(element.querySelector('.modal.show')).not.toBeNull();
    expect(element.querySelector('.modal.show .modal-footer a')).toBeNull();
  });

  it('no cierra el detalle con teclas distintas de Escape en el diálogo ni en el fondo', async () => {
    await setup();

    findButton(element, 'Ver detalle')?.click();
    await fixture.whenStable();

    const targets = [
      element.querySelector<HTMLElement>('.modal.show'),
      element.querySelector<HTMLElement>('.modal-backdrop'),
    ];
    expect(targets).toEqual([expect.anything(), expect.anything()]);

    for (const target of targets) {
      for (const key of ['Tab', 'Enter', ' ']) {
        target?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        await fixture.whenStable();

        expect(element.querySelector('.modal.show')).not.toBeNull();
      }
    }
  });

  it('cierra el detalle con Escape', async () => {
    await setup();

    findButton(element, 'Ver detalle')?.click();
    await fixture.whenStable();

    expect(element.querySelector('.modal.show')).not.toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();

    expect(element.querySelector('.modal.show')).toBeNull();
  });

  it('cierra el detalle con el fondo, pero no al hacer clic dentro del diálogo', async () => {
    await setup();

    findButton(element, 'Ver detalle')?.click();
    await fixture.whenStable();

    element.querySelector<HTMLElement>('.modal.show .modal-content')?.click();
    await fixture.whenStable();
    expect(element.querySelector('.modal.show')).not.toBeNull();

    element.querySelector<HTMLElement>('.modal.show')?.click();
    await fixture.whenStable();
    expect(element.querySelector('.modal.show')).toBeNull();
  });

  it('no cierra el detalle mientras se marca como leída', async () => {
    await setup();
    const pending = new Subject<void>();
    fake.pendingMark = pending;

    findButton(element, 'Ver detalle')?.click();
    await fixture.whenStable();

    (element.querySelector('.modal.show .btn-primary') as HTMLButtonElement).click();
    fixture.detectChanges();

    element.querySelector<HTMLButtonElement>('.modal.show [aria-label="Cerrar"]')?.click();
    fixture.detectChanges();

    expect(element.querySelector('.modal.show')).not.toBeNull();

    pending.next();
    pending.complete();
    await fixture.whenStable();

    expect(element.querySelector('.modal.show')?.textContent).toContain('Leída');
  });

  it('muestra el error dentro del modal si no se puede marcar como leída', async () => {
    await setup();
    fake.failMark = true;

    findButton(element, 'Ver detalle')?.click();
    await fixture.whenStable();
    (element.querySelector('.modal.show .btn-primary') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(element.querySelector('.modal.show')?.textContent).toContain(
      'La notificación ya no existe o no se encontró.',
    );
  });

  it('pagina con las páginas que devuelve el backend', async () => {
    const many = [...Array(12).keys()].map((index) => ({
      ...NOTIFICATIONS[0],
      id: `n-${index}`,
      title: `Notificación ${index}`,
    }));
    await setup(many);

    expect(element.textContent).toContain('Página 1 de 2');
    expect(element.querySelectorAll('article')).toHaveLength(10);

    findButton(element, 'Siguiente')?.click();
    await fixture.whenStable();

    expect(fake.requested[1]).toEqual({ page: 1, size: 10 });
    expect(element.textContent).toContain('Página 2 de 2');
    expect(element.querySelectorAll('article')).toHaveLength(2);
  });
});
