import { HttpClient, HttpHeaders } from '@angular/common/http';
import { DOCUMENT } from '@angular/common';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { catchError, map, of, Subject, switchMap, takeUntil, tap, type Subscription } from 'rxjs';
import type { MonoTypeOperatorFunction, Observable } from 'rxjs';
import { environment } from '@env/environment';
import { ROLE_LABELS, type UserRole } from '@features/employees/models/employee.model';

export interface AuthUser {
  fullName: string;
  email: string;
  role: UserRole;
  mustChangePassword: boolean;
  id?: string;
  avatarUrl?: string | null;
}

/** `other-tab`: se cerró (o venció) en otra pestaña o ventana del mismo navegador. */
export type SessionEndReason = 'expired' | 'unauthorized' | 'logout' | 'other-tab';

const SESSION_END_REASONS: SessionEndReason[] = ['expired', 'unauthorized', 'logout', 'other-tab'];
const SESSION_END_KEY = 'pigco_session_end';

/** Convierte una ruta relativa del backend (`/files/…`) en URL absoluta de la API. */
export function resolveApiUrl(path: string): string {
  if (/^(https?:|blob:|data:)/.test(path)) {
    return path;
  }
  return `${environment.apiUrl}${path.startsWith('/') ? path : `/${path}`}`;
}

/** `/users/1/avatar?v=42` → `/users/1/avatar`: identifica la foto sin importar su versión. */
export function avatarBase(path: string): string {
  return path.split('?')[0] ?? path;
}

const AVATAR_CACHE_KEY = 'pigco_avatar_cache';
/** Lado corto de la miniatura en px: nítida en el avatar más grande (7.5rem) con pantallas 2x. */
const AVATAR_CACHE_SIZE = 320;

interface CachedAvatar {
  path: string;
  dataUrl: string;
}

/**
 * Reduce la foto a una miniatura `data:` (unos KB) para guardarla en `localStorage`.
 * Devuelve `null` si el navegador no puede procesar la imagen.
 */
async function toThumbnailDataUrl(image: Blob): Promise<string | null> {
  if (typeof createImageBitmap !== 'function') {
    return null;
  }

  const bitmap = await createImageBitmap(image);
  try {
    const scale = Math.min(1, AVATAR_CACHE_SIZE / Math.min(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));

    const context = canvas.getContext('2d');
    if (!context) {
      return null;
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', 0.85);
  } finally {
    bitmap.close();
  }
}

interface LoginRequest {
  email: string;
  password: string;
}

interface LoginResponse {
  token: string;
  tokenType: string;
  expiresIn: number;
  role: string;
  mustChangePassword: boolean;
  /** El backend puede omitirlo; en ese caso se deriva del correo. */
  fullName?: string;
  avatarUrl?: string | null;
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly http = inject(HttpClient);

  private readonly storageKey = 'pigco_user';
  private readonly tokenKey = 'pigco_token';
  private readonly expiresAtKey = 'pigco_token_expires_at';

  private readonly currentUserState = signal<AuthUser | null>(this.readStoredUser());
  private readonly avatarSrcState = signal<string | null>(null);
  private avatarPath: string | null = null;
  private avatarRequest: Subscription | null = null;

  /**
   * Emite al cerrar la sesión. Las peticiones que escriben datos del usuario se cancelan
   * con él: una respuesta tardía no debe revivir el nombre o la foto de quien ya salió
   * (ni pisar los de quien inicie sesión después en el mismo navegador).
   */
  private readonly sessionEnded$ = new Subject<void>();

  private readonly sessionEndedInOtherTab$ = new Subject<void>();

  /**
   * Emite cuando otra pestaña cierra la sesión (o entra con otra cuenta). Esta pestaña
   * ya quedó sin sesión; quien muestra la aplicación decide a dónde llevar al usuario.
   */
  readonly sessionEndedInOtherTab = this.sessionEndedInOtherTab$.asObservable();

  /** Usuario de la sesión; reactivo para que el encabezado se actualice al editar el perfil. */
  readonly currentUser = this.currentUserState.asReadonly();

  /** Foto del usuario (`blob:` o miniatura `data:`), lista para `<img [src]>`; `null` = iniciales. */
  readonly avatarSrc = this.avatarSrcState.asReadonly();

  /**
   * Ruta base (sin `?v=`) de la foto del usuario autenticado. Permite reconocer su foto
   * en listas cargadas antes de cambiarla y mostrar la actual sin recargar la página.
   */
  readonly ownAvatarBase = computed(() => {
    const user = this.currentUser();
    if (user?.id) {
      return `/users/${user.id}/avatar`;
    }
    return user?.avatarUrl ? avatarBase(user.avatarUrl) : null;
  });

  constructor() {
    // Al recargar, la foto sale de la miniatura guardada: se ve desde el primer
    // pintado, sin pasar por las iniciales ni esperar la descarga.
    this.restoreCachedAvatar();

    // Se difiere a propósito: la petición pasa por `authInterceptor`, que inyecta este
    // mismo servicio. Lanzarla dentro del constructor provoca una dependencia circular
    // (NG0200), la descarga falla y al refrescar la página se pierde la foto.
    queueMicrotask(() => this.syncAvatar(this.currentUser()?.avatarUrl ?? null));

    // Las pestañas comparten `localStorage`, pero cada una guarda el usuario en memoria.
    // Sin esto, al cerrar sesión en otra pestaña esta seguiría mostrando nombre y foto.
    const view = inject(DOCUMENT).defaultView;
    view?.addEventListener('storage', this.onStorage);
    inject(DestroyRef).onDestroy(() => view?.removeEventListener('storage', this.onStorage));
  }

  /** Solo llega desde otras pestañas: el navegador no avisa a la que hizo el cambio. */
  private readonly onStorage = (event: StorageEvent): void => {
    // `key === null` significa `localStorage.clear()`.
    if (
      event.storageArea !== localStorage ||
      (event.key !== null && event.key !== this.storageKey)
    ) {
      return;
    }

    const current = this.currentUser();
    const stored = this.readStoredUser();

    if (current && current.email !== stored?.email) {
      // Cerró sesión o entró otra cuenta: los datos en pantalla ya no son de esta sesión.
      // Solo se limpia la memoria: el almacenamiento es de la otra pestaña (puede tener
      // una sesión nueva) y borrarlo la cerraría también allá.
      this.clearSessionState({ keepStoredAvatar: true });
      this.rememberSessionEnd('other-tab');
      this.sessionEndedInOtherTab$.next();
      return;
    }

    // Misma cuenta (p. ej. cambió su nombre o foto en otra pestaña) o una sesión nueva
    // mientras esta pestaña estaba en el login: se adopta tal cual.
    if (stored) {
      this.currentUserState.set(stored);
      this.syncAvatar(stored.avatarUrl ?? null);
    }
  };

  login(email: string, password: string): Observable<AuthUser> {
    const trimmedEmail = email.trim();
    const request: LoginRequest = {
      email: trimmedEmail,
      password,
    };

    return this.http.post<LoginResponse>(`${environment.apiUrl}/auth/login`, request).pipe(
      map((response) => {
        if (!Object.hasOwn(ROLE_LABELS, response.role)) {
          throw new Error('El rol recibido no es válido.');
        }

        const user: AuthUser = {
          fullName: response.fullName?.trim() || this.displayNameFromEmail(trimmedEmail),
          email: trimmedEmail,
          role: response.role as UserRole,
          mustChangePassword: response.mustChangePassword,
          avatarUrl: response.avatarUrl ?? null,
        };

        return { user, token: response.token, expiresIn: response.expiresIn };
      }),
      tap(({ user, token, expiresIn }) => {
        this.persistUser(user);
        localStorage.setItem(this.tokenKey, token);
        localStorage.setItem(this.expiresAtKey, String(Date.now() + expiresIn * 1000));
      }),
      map(({ user }) => user),
    );
  }

  /** "marisol.garcia@pigco.com" → "Marisol Garcia" si el backend no envía el nombre. */
  private displayNameFromEmail(email: string): string {
    const localPart = email.split('@')[0] ?? '';
    const words = localPart
      .split(/[._-]+/)
      .filter((word) => word.length > 0)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());

    return words.join(' ') || email;
  }

  changePassword(currentPassword: string, newPassword: string): Observable<void> {
    const token = this.getToken();

    return this.http
      .put<void>(
        `${environment.apiUrl}/users/me/password`,
        {
          currentPassword,
          newPassword,
        },
        {
          headers: new HttpHeaders({
            Authorization: `Bearer ${token}`,
          }),
        },
      )
      .pipe(
        this.untilSessionEnds(),
        tap(() => {
          const user = this.currentUser();
          if (user) {
            this.persistUser({ ...user, mustChangePassword: false });
          }
        }),
        map(() => undefined),
      );
  }

  /** Refresca los datos de la sesión con `/users/me` (p. ej. sesiones previas a tener foto). */
  getProfile(): Observable<AuthUser> {
    return this.http.get<Partial<AuthUser>>(`${environment.apiUrl}/users/me`).pipe(
      this.untilSessionEnds(),
      map((profile) => this.mergeCurrentUser(profile)),
    );
  }

  /**
   * Sube la nueva foto. Al terminar se muestra el propio archivo como avatar,
   * así no hace falta volver a descargar la imagen que el usuario acaba de elegir.
   */
  updateAvatar(file: File): Observable<AuthUser> {
    const body = new FormData();
    body.append('file', file);

    return this.http.put<Partial<AuthUser>>(`${environment.apiUrl}/users/me/avatar`, body).pipe(
      this.untilSessionEnds(),
      switchMap(({ avatarUrl, ...profile }) => {
        const avatarPath = avatarUrl?.trim();
        if (avatarPath) {
          this.showAvatar(avatarPath, URL.createObjectURL(file));
          void this.cacheAvatar(avatarPath, file);
          return of(this.mergeCurrentUser({ ...profile, avatarUrl: avatarPath }));
        }
        return this.recoverUploadedAvatar(file, profile);
      }),
    );
  }

  /**
   * La subida fue exitosa pero la respuesta no trajo la ruta de la foto. Una subida
   * correcta siempre deja foto, así que `null` aquí es un dato faltante, no "sin foto":
   * no se borra la ruta guardada ni la miniatura. Se muestra el archivo elegido y se
   * pide la ruta real a `/users/me`; si tampoco llega, se conserva lo que ya había.
   */
  private recoverUploadedAvatar(file: File, profile: Partial<AuthUser>): Observable<AuthUser> {
    // Se etiqueta con la ruta guardada para que `syncAvatar` no vuelva a bajar la foto
    // anterior; si `/users/me` trae otra ruta, esa sí se descarga y se guarda.
    this.showAvatar(this.currentUser()?.avatarUrl ?? null, URL.createObjectURL(file));
    const user = this.mergeCurrentUser(profile);

    return this.getProfile().pipe(
      // La foto ya se subió: un fallo al refrescar no debe mostrarse como error de subida.
      catchError(() => of(user)),
    );
  }

  /** Solo el nombre: el correo y el rol los administra Capital Humano. */
  updateProfile(fullName: string): Observable<AuthUser> {
    return this.http
      .put<Partial<AuthUser>>(`${environment.apiUrl}/users/me`, { fullName: fullName.trim() })
      .pipe(
        this.untilSessionEnds(),
        map((profile) => this.mergeCurrentUser(profile)),
      );
  }

  deleteAvatar(): Observable<void> {
    return this.http.delete<void>(`${environment.apiUrl}/users/me/avatar`).pipe(
      this.untilSessionEnds(),
      tap(() => this.mergeCurrentUser({ avatarUrl: null })),
    );
  }

  getCurrentUser(): AuthUser | null {
    return this.currentUser();
  }

  /**
   * Completa la petición sin emitir si la sesión termina antes de la respuesta.
   * Al cancelar la suscripción se aborta la llamada HTTP: la respuesta nunca se procesa.
   */
  private untilSessionEnds<T>(): MonoTypeOperatorFunction<T> {
    return takeUntil(this.sessionEnded$);
  }

  private mergeCurrentUser(changes: Partial<AuthUser>): AuthUser {
    const current = this.currentUser();
    const user = { ...current, ...changes } as AuthUser;
    // Segunda barrera: sin sesión no se guarda nada. Un usuario "parcial" en el
    // almacenamiento haría que la próxima carga pinte datos de una sesión cerrada.
    if (current) {
      this.persistUser(user);
    }
    return user;
  }

  private readStoredUser(): AuthUser | null {
    // Un valor dañado se trata como "sin sesión" en lugar de romper la aplicación
    // (o el aviso de otra pestaña).
    try {
      const user = localStorage.getItem(this.storageKey);
      return user ? (JSON.parse(user) as AuthUser) : null;
    } catch {
      return null;
    }
  }

  private persistUser(user: AuthUser): void {
    localStorage.setItem(this.storageKey, JSON.stringify(user));
    this.currentUserState.set(user);
    this.syncAvatar(user.avatarUrl ?? null);
  }

  /**
   * Descarga la foto con `HttpClient` (el interceptor añade el token, que un `<img>`
   * no enviaría). Solo se pide de nuevo cuando cambia la ruta en el backend.
   */
  private syncAvatar(avatarPath: string | null): void {
    if (avatarPath === this.avatarPath) {
      return;
    }

    if (!avatarPath) {
      this.showAvatar(null, null);
      return;
    }

    // La foto anterior sigue a la vista hasta que llega la nueva: así no parpadea.
    this.avatarRequest?.unsubscribe();
    this.avatarPath = avatarPath;
    this.avatarRequest = this.http
      .get(resolveApiUrl(avatarPath), { responseType: 'blob' })
      .subscribe({
        next: (blob) => {
          this.showAvatar(avatarPath, URL.createObjectURL(blob));
          void this.cacheAvatar(avatarPath, blob);
        },
        // Sin foto se muestran las iniciales. La ruta no queda marcada como cargada,
        // así la próxima sincronización (p. ej. `getProfile`) vuelve a intentarlo.
        error: () => this.showAvatar(null, null),
      });
  }

  /** `keepStoredAvatar`: no borra la miniatura compartida (puede ser de otra pestaña). */
  private showAvatar(
    avatarPath: string | null,
    src: string | null,
    { keepStoredAvatar = false } = {},
  ): void {
    this.avatarRequest?.unsubscribe();
    this.avatarRequest = null;

    const previous = this.avatarSrcState();
    if (previous?.startsWith('blob:') && previous !== src) {
      URL.revokeObjectURL(previous);
    }

    this.avatarPath = avatarPath;
    this.avatarSrcState.set(src);

    if (!avatarPath && !keepStoredAvatar) {
      this.clearCachedAvatar();
    }
  }

  /** Usa la miniatura guardada si corresponde a la foto vigente (la ruta lleva versión). */
  private restoreCachedAvatar(): void {
    const avatarPath = this.currentUser()?.avatarUrl ?? null;
    const cached = this.readCachedAvatar();

    if (avatarPath && cached?.path === avatarPath) {
      this.avatarPath = avatarPath;
      this.avatarSrcState.set(cached.dataUrl);
    } else if (cached) {
      this.clearCachedAvatar();
    }
  }

  private readCachedAvatar(): CachedAvatar | null {
    try {
      const cached = JSON.parse(localStorage.getItem(AVATAR_CACHE_KEY) ?? 'null') as CachedAvatar;
      return cached?.path && cached.dataUrl?.startsWith('data:image/') ? cached : null;
    } catch {
      return null;
    }
  }

  private async cacheAvatar(avatarPath: string, image: Blob): Promise<void> {
    try {
      const dataUrl = await toThumbnailDataUrl(image);
      // Si mientras tanto cambió o se quitó la foto, esta miniatura ya no aplica.
      if (dataUrl && this.avatarPath === avatarPath) {
        const cached: CachedAvatar = { path: avatarPath, dataUrl };
        localStorage.setItem(AVATAR_CACHE_KEY, JSON.stringify(cached));
      }
    } catch {
      // Es una mejora: sin miniatura (cuota llena, imagen ilegible) solo se descarga al recargar.
    }
  }

  private clearCachedAvatar(): void {
    try {
      localStorage.removeItem(AVATAR_CACHE_KEY);
    } catch {
      // Sin acceso al almacenamiento no hay nada que limpiar.
    }
  }

  getToken(): string | null {
    return localStorage.getItem(this.tokenKey);
  }

  isAuthenticated(): boolean {
    // Sin token o sin usuario no hay sesión que cerrar: se responde sin efectos
    // secundarios (los guards lo consultan en cada navegación).
    if (this.getToken() === null || this.getCurrentUser() === null) {
      return false;
    }

    const expiresAt = this.getExpiresAt();

    // Sin fecha de expiración guardada (sesión de una versión anterior): no es válida.
    if (expiresAt === null) {
      this.logout();
      return false;
    }

    // Solo una sesión real que venció se cierra y avisa en el login.
    if (Date.now() >= expiresAt) {
      this.endSession('expired');
      return false;
    }

    return true;
  }

  getExpiresAt(): number | null {
    const expiresAt = Number(localStorage.getItem(this.expiresAtKey));

    return expiresAt > 0 ? expiresAt : null;
  }

  logout(): void {
    this.clearSessionState();
    localStorage.removeItem(this.storageKey);
    localStorage.removeItem(this.tokenKey);
    localStorage.removeItem(this.expiresAtKey);
  }

  endSession(reason: SessionEndReason): void {
    const expiresAt = this.getExpiresAt();
    const finalReason: SessionEndReason =
      reason === 'unauthorized' && expiresAt !== null && Date.now() >= expiresAt
        ? 'expired'
        : reason;

    this.logout();
    this.rememberSessionEnd(finalReason);
  }

  /**
   * Olvida la sesión en esta pestaña sin tocar el almacenamiento compartido. Primero se
   * cortan las peticiones en curso, antes de limpiar el estado que reescribirían.
   */
  private clearSessionState({ keepStoredAvatar = false } = {}): void {
    this.sessionEnded$.next();
    this.currentUserState.set(null);
    this.showAvatar(null, null, { keepStoredAvatar });
  }

  private rememberSessionEnd(reason: SessionEndReason): void {
    try {
      sessionStorage.setItem(SESSION_END_KEY, reason);
    } catch {
      // Storage may be unavailable; persisting the reason is best-effort.
    }
  }

  consumeSessionEndReason(): SessionEndReason | null {
    try {
      const reason = sessionStorage.getItem(SESSION_END_KEY);
      sessionStorage.removeItem(SESSION_END_KEY);

      return SESSION_END_REASONS.includes(reason as SessionEndReason)
        ? (reason as SessionEndReason)
        : null;
    } catch {
      return null;
    }
  }
}
