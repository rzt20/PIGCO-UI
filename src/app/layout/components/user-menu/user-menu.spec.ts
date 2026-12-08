import { vi } from 'vitest';
import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { AuthService, type AuthUser } from '@core/auth/auth.service';
import type { RealtimeEvent } from '@core/realtime/realtime-event.model';
import { RealtimeService } from '@core/realtime/realtime.service';
import { of, Subject } from 'rxjs';
import { UserMenu } from './user-menu';

const USER: AuthUser = {
  fullName: 'Laura Gutiérrez Ramos',
  email: 'laura.gutierrez@pigco.com',
  id: 'user-1',
  role: 'HUMAN_CAPITAL',
  mustChangePassword: false,
};

describe('UserMenu', () => {
  let fixture: ComponentFixture<UserMenu>;
  let element: HTMLElement;
  const endSession = vi.fn();
  const avatarSrc = signal<string | null>(null);
  const getProfile = vi.fn(() => of(USER));
  let realtimeEvents: Subject<RealtimeEvent>;

  const openMenu = async (): Promise<void> => {
    element.querySelector<HTMLButtonElement>('.user-menu-toggle')?.click();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    endSession.mockReset();
    avatarSrc.set(null);
    getProfile.mockClear();
    realtimeEvents = new Subject<RealtimeEvent>();
    await TestBed.configureTestingModule({
      imports: [UserMenu],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { currentUser: signal(USER), avatarSrc, endSession, getProfile },
        },
        { provide: RealtimeService, useValue: { events$: realtimeEvents.asObservable() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(UserMenu);
    element = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  const profileUpdated = (resourceId: string): RealtimeEvent => ({
    type: 'USER_PROFILE_UPDATED',
    resourceId,
    occurredAt: '2026-11-27T10:00:00Z',
  });

  it('trae el perfil vigente cuando se cambió desde otra sesión del mismo usuario', () => {
    realtimeEvents.next(profileUpdated('user-1'));
    expect(getProfile).toHaveBeenCalledTimes(1);
  });

  it('ignora los cambios de perfil de otras personas', () => {
    realtimeEvents.next(profileUpdated('user-2'));
    expect(getProfile).not.toHaveBeenCalled();
  });

  it('muestra las iniciales, el nombre y el rol del usuario autenticado', () => {
    expect(element.querySelector('.user-avatar')?.textContent?.trim()).toBe('LG');
    expect(element.textContent).toContain('Laura Gutiérrez Ramos');
    expect(element.textContent).toContain('Capital Humano (CCHH)');
  });

  it('muestra la foto de perfil en lugar de las iniciales cuando existe', async () => {
    avatarSrc.set('blob:foto-de-prueba');
    await fixture.whenStable();

    const image = element.querySelector<HTMLImageElement>('.user-avatar img');
    expect(image?.getAttribute('src')).toBe('blob:foto-de-prueba');
  });

  it('enlaza a "Editar perfil" desde el menú', async () => {
    await openMenu();

    const editLink = element.querySelector<HTMLAnchorElement>('a[role="menuitem"]');
    expect(editLink?.textContent).toContain('Editar perfil');
    expect(editLink?.querySelector('.bi-pencil')).not.toBeNull();
    expect(editLink?.getAttribute('href')).toBe('/profile');
  });

  it('cierra la sesión desde el menú', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    await openMenu();

    expect(element.textContent).toContain('laura.gutierrez@pigco.com');

    element.querySelector<HTMLButtonElement>('.user-menu-item-danger')?.click();

    expect(endSession).toHaveBeenCalledWith('logout');
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });
});
