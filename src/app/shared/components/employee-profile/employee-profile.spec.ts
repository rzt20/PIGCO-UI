import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { AuthService } from '@core/auth/auth.service';
import { EmployeeProfile } from './employee-profile';

describe('EmployeeProfile', () => {
  const setup = (
    photoUrl: string,
  ): {
    fixture: ComponentFixture<EmployeeProfile>;
    avatarSrc: WritableSignal<string | null>;
    httpMock: HttpTestingController;
  } => {
    const avatarSrc = signal<string | null>('blob:foto-actual');
    TestBed.configureTestingModule({
      imports: [EmployeeProfile],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { avatarSrc, ownAvatarBase: computed(() => '/users/1/avatar') },
        },
      ],
    });
    const fixture = TestBed.createComponent(EmployeeProfile);
    fixture.componentRef.setInput('fullName', 'Marisol García');
    fixture.componentRef.setInput('position', 'Analista');
    fixture.componentRef.setInput('photoUrl', photoUrl);
    fixture.detectChanges();
    return { fixture, avatarSrc, httpMock: TestBed.inject(HttpTestingController) };
  };

  const imageSrc = (element: HTMLElement): string | null =>
    element.querySelector('img')?.getAttribute('src') ?? null;

  it('usa la foto de la sesión para el usuario autenticado y se actualiza al cambiarla', () => {
    const { fixture, avatarSrc, httpMock } = setup('/users/1/avatar?v=viejo');
    const element = fixture.nativeElement as HTMLElement;

    expect(imageSrc(element)).toBe('blob:foto-actual');

    avatarSrc.set('blob:foto-nueva');
    fixture.detectChanges();

    expect(imageSrc(element)).toBe('blob:foto-nueva');
    httpMock.verify();
  });

  it('descarga la foto de otras personas', () => {
    const { httpMock } = setup('/users/2/avatar?v=1');

    httpMock.expectOne((request) => request.url.endsWith('/users/2/avatar?v=1'));
    httpMock.verify();
  });

  it('la tarjeta de la lista y el detalle abierto comparten una sola descarga', () => {
    const { httpMock } = setup('/users/2/avatar?v=1');
    const detail = TestBed.createComponent(EmployeeProfile);
    detail.componentRef.setInput('fullName', 'Marisol García');
    detail.componentRef.setInput('position', 'Analista');
    detail.componentRef.setInput('photoUrl', '/users/2/avatar?v=1');
    detail.componentRef.setInput('size', 'lg');
    detail.detectChanges();

    httpMock.expectOne((request) => request.url.endsWith('/users/2/avatar?v=1'));
    httpMock.verify();
  });
});
