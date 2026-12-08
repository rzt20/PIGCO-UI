import { vi } from 'vitest';
import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService, type AuthUser } from '@core/auth/auth.service';
import type { UserRole } from '@features/employees/models/employee.model';
import { NotificationBellSource } from '@features/notifications/services/notification-bell.source';
import { RealtimeService } from '@core/realtime/realtime.service';
import { Layout } from './layout';
import { NAV_ITEMS } from './nav-items';

function createUser(role: UserRole): AuthUser {
  return {
    fullName: 'Laura Gutiérrez',
    email: 'laura.gutierrez@pigco.com',
    role,
    mustChangePassword: false,
  };
}

async function createLayout(role: UserRole): Promise<ComponentFixture<Layout>> {
  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [Layout],
    providers: [
      provideRouter([]),
      {
        provide: AuthService,
        useValue: {
          getCurrentUser: () => createUser(role),
          currentUser: signal(createUser(role)),
          avatarSrc: signal(null),
          getExpiresAt: () => null,
          getToken: () => null,
          sessionEndedInOtherTab: of(),
        },
      },
      {
        provide: RealtimeService,
        useValue: { events$: of(), connect: vi.fn(), disconnect: vi.fn() },
      },
      {
        provide: NotificationBellSource,
        useValue: {
          load: () => of({ recent: [], unreadCount: 0, unreadIds: [] }),
          markAsRead: () => of(undefined),
          markAllAsRead: () => of(undefined),
        },
      },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(Layout);
  await fixture.whenStable();

  return fixture;
}

describe('Layout', () => {
  it('muestra una entrada del menú por elemento del nav con permisos', async () => {
    const fixture = await createLayout('HUMAN_CAPITAL');
    const links = (fixture.nativeElement as HTMLElement).querySelectorAll('nav a.nav-link');

    expect(links.length).toBe(NAV_ITEMS.length);
  });

  it('oculta a un colaborador las entradas restringidas por rol', async () => {
    const fixture = await createLayout('COLLABORATOR');
    const links = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('nav a.nav-link'),
    );
    const restrictedCount = NAV_ITEMS.filter((item) => item.roles).length;

    expect(links.length).toBe(NAV_ITEMS.length - restrictedCount);
    expect(links.some((link) => link.textContent?.includes('Empleados'))).toBe(false);
    expect(links.some((link) => link.textContent?.includes('Bajas'))).toBe(false);
  });

  it('muestra la campana y el usuario autenticado en la esquina del encabezado', async () => {
    const fixture = await createLayout('COLLABORATOR');
    const header = (fixture.nativeElement as HTMLElement).querySelector('header');

    expect(header?.querySelector('app-notification-bell')).not.toBeNull();
    expect(header?.querySelector('app-user-menu')?.textContent).toContain('Laura Gutiérrez');
    // El perfil y "Cerrar sesión" ya no se repiten en el menú lateral.
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('aside')?.textContent,
    ).not.toContain('Cerrar sesión');
  });

  it('no muestra Notificaciones en el menú lateral: solo queda la campana', async () => {
    const fixture = await createLayout('HUMAN_CAPITAL');
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('aside')?.textContent).not.toContain('Notificaciones');
    expect(element.querySelector('header app-notification-bell')).not.toBeNull();
  });

  it('contrae el menú lateral al pulsar el interruptor', async () => {
    const fixture = await createLayout('HUMAN_CAPITAL');
    const element = fixture.nativeElement as HTMLElement;

    element.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click();
    await fixture.whenStable();

    expect(element.querySelector('aside')?.classList).toContain('collapsed');
  });
});
