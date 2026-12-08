import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, ReplaySubject, share } from 'rxjs';

import { resolveApiUrl } from '@core/auth/auth.service';

/**
 * Descarga imágenes protegidas del backend (un `<img src>` no enviaría el token) y
 * comparte una sola descarga y un solo `blob:` entre todo lo que muestra la misma
 * imagen a la vez, p. ej. la tarjeta de la lista y el detalle del empleado abierto
 * encima.
 *
 * La URL incluye la versión (`?v=`): una foto nueva es otra entrada, nunca la anterior.
 * El `blob:` se libera cuando el último componente deja de usarlo, así que no se
 * acumulan imágenes en memoria al recorrer listas largas.
 */
@Injectable({ providedIn: 'root' })
export class ProtectedImages {
  private readonly http = inject(HttpClient);
  private readonly images = new Map<string, Observable<string>>();

  /**
   * URL `blob:` lista para `<img [src]>`. Mientras haya alguien suscrito sigue siendo
   * válida; al cancelar la última suscripción se aborta la descarga o se libera el blob.
   */
  load(path: string): Observable<string> {
    const url = resolveApiUrl(path);
    let image$ = this.images.get(url);

    if (!image$) {
      image$ = this.download(url);
      this.images.set(url, image$);
    }

    return image$;
  }

  private download(url: string): Observable<string> {
    const image$: Observable<string> = new Observable<string>((subscriber) => {
      let objectUrl: string | null = null;

      // No se completa al terminar la descarga: el blob vive mientras haya suscriptores.
      const request = this.http.get(url, { responseType: 'blob' }).subscribe({
        next: (blob) => {
          objectUrl = URL.createObjectURL(blob);
          subscriber.next(objectUrl);
        },
        error: (error: unknown) => subscriber.error(error),
      });

      // Al irse el último suscriptor, o si la descarga falla (el siguiente reintenta).
      return () => {
        request.unsubscribe();
        if (objectUrl) {
          URL.revokeObjectURL(objectUrl);
        }
        if (this.images.get(url) === image$) {
          this.images.delete(url);
        }
      };
    }).pipe(
      share({
        connector: () => new ReplaySubject<string>(1),
        resetOnError: true,
        resetOnComplete: true,
        resetOnRefCountZero: true,
      }),
    );

    return image$;
  }
}
