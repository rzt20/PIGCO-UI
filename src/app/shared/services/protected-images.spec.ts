import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '@env/environment';
import { ProtectedImages } from './protected-images';

const PHOTO = '/users/2/avatar?v=1';
const PHOTO_URL = `${environment.apiUrl}${PHOTO}`;

describe('ProtectedImages', () => {
  let images: ProtectedImages;
  let httpMock: HttpTestingController;
  let revoke: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    images = TestBed.inject(ProtectedImages);
    httpMock = TestBed.inject(HttpTestingController);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:foto');
    revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  it('descarga una sola vez la foto que se muestra en dos lugares a la vez', () => {
    const shown: string[] = [];

    const card = images.load(PHOTO).subscribe((src) => shown.push(src));
    const detail = images.load(PHOTO).subscribe((src) => shown.push(src));
    httpMock.expectOne(PHOTO_URL).flush(new Blob(['png']));

    // Quien llega cuando la foto ya está lista la recibe al instante, sin descargar.
    const late = images.load(PHOTO).subscribe((src) => shown.push(src));

    expect(shown).toEqual(['blob:foto', 'blob:foto', 'blob:foto']);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    card.unsubscribe();
    detail.unsubscribe();
    late.unsubscribe();
  });

  it('libera el blob solo cuando nadie más lo muestra', () => {
    const card = images.load(PHOTO).subscribe();
    const detail = images.load(PHOTO).subscribe();
    httpMock.expectOne(PHOTO_URL).flush(new Blob(['png']));

    detail.unsubscribe();
    expect(revoke).not.toHaveBeenCalled();

    card.unsubscribe();
    expect(revoke).toHaveBeenCalledWith('blob:foto');

    // Ya liberada: si vuelve a mostrarse, se descarga de nuevo (el blob anterior no sirve).
    images.load(PHOTO).subscribe().unsubscribe();
    expect(httpMock.expectOne(PHOTO_URL).cancelled).toBe(true);
  });

  it('cancela la descarga si todos dejan de mostrarla antes de que llegue', () => {
    const card = images.load(PHOTO).subscribe();
    const request = httpMock.expectOne(PHOTO_URL);

    card.unsubscribe();

    expect(request.cancelled).toBe(true);
  });

  it('una versión nueva de la foto es otra descarga', () => {
    const before = images.load(PHOTO).subscribe();
    const after = images.load('/users/2/avatar?v=2').subscribe();

    httpMock.expectOne(PHOTO_URL).flush(new Blob(['png']));
    httpMock.expectOne(`${environment.apiUrl}/users/2/avatar?v=2`).flush(new Blob(['png']));
    before.unsubscribe();
    after.unsubscribe();
  });

  it('si la descarga falla, el siguiente intento vuelve a pedirla', () => {
    let failed = false;
    images.load(PHOTO).subscribe({ error: () => (failed = true) });
    httpMock.expectOne(PHOTO_URL).flush(null, { status: 500, statusText: 'Error' });
    expect(failed).toBe(true);

    const retry = images.load(PHOTO).subscribe();
    httpMock.expectOne(PHOTO_URL).flush(new Blob(['png']));
    retry.unsubscribe();
  });
});
