import { inject, Injectable, InjectionToken } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Client, type IFrame, type IMessage } from '@stomp/stompjs';
import { filter, Subject } from 'rxjs';
import { environment } from '@env/environment';
import { AuthService } from '@core/auth/auth.service';
import {
  affectsRealtimeDomain,
  type RealtimeDomain,
  type RealtimeEvent,
} from './realtime-event.model';

/** Destino lógico por usuario; el broker lo resuelve según el principal autenticado. */
export const REALTIME_USER_QUEUE = '/user/queue/pigco-events';

/** Prefijo del mensaje de rechazo de `JwtWebSocketAuthenticationInterceptor`. */
const UNAUTHORIZED_MARKER = 'Unauthorized';

/** Se puede sustituir en pruebas para no abrir un WebSocket real. */
export const REALTIME_WEBSOCKET_FACTORY = new InjectionToken<(url: string) => WebSocket>(
  'REALTIME_WEBSOCKET_FACTORY',
  {
    providedIn: 'root',
    factory: () => (url) => new WebSocket(url),
  },
);

/**
 * Conexión STOMP única por sesión. El JWT se envía en la cabecera CONNECT, igual
 * que en las peticiones HTTP; el backend resuelve la cola según el usuario autenticado.
 */
@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private readonly authService = inject(AuthService);
  private readonly webSocketFactory = inject(REALTIME_WEBSOCKET_FACTORY);

  private readonly eventsSubject = new Subject<RealtimeEvent>();
  /** Avisos de invalidación; cada vista filtra los que le afectan (ver `onRealtimeChange`). */
  readonly events$ = this.eventsSubject.asObservable();

  private client: Client | null = null;

  /** Llamado por Layout mientras la sesión está activa. */
  connect(): void {
    if (this.client?.active || !this.canConnect()) {
      return;
    }

    // Las vistas ya cargan sus datos al crearse; solo tras una caída hay que recargarlas.
    let hasConnectedBefore = false;

    const client = new Client({
      webSocketFactory: () => this.webSocketFactory(environment.wsUrl),
      reconnectDelay: 5_000,
      heartbeatIncoming: 10_000,
      heartbeatOutgoing: 10_000,
      // Se lee el token en cada intento para que las reconexiones no usen uno caducado.
      beforeConnect: (stomp) => {
        const token = this.authService.getToken();
        if (!token || !this.canConnect()) {
          this.disconnect();
          return;
        }
        stomp.connectHeaders = { Authorization: `Bearer ${token}` };
      },
      onConnect: () => {
        client.subscribe(REALTIME_USER_QUEUE, (message) => this.handleMessage(message));

        if (hasConnectedBefore) {
          this.emit({
            type: 'RECONNECTED',
            resourceId: null,
            occurredAt: new Date().toISOString(),
          });
        }
        hasConnectedBefore = true;
      },
      onStompError: (frame) => this.handleStompError(frame),
    });

    this.client = client;
    client.activate();
  }

  /** Llamado al destruir Layout (logout, expiración o navegación a /login). */
  disconnect(): void {
    void this.client?.deactivate();
    this.client = null;
  }

  private canConnect(): boolean {
    const user = this.authService.getCurrentUser();
    return !!this.authService.getToken() && !!user && !user.mustChangePassword;
  }

  private handleStompError(frame: IFrame): void {
    const detail = `${frame.headers['message'] ?? ''} ${frame.body ?? ''}`;
    if (detail.includes(UNAUTHORIZED_MARKER)) {
      this.authService.endSession('unauthorized');
      this.disconnect();
    }
  }

  private handleMessage(message: IMessage): void {
    try {
      const event = JSON.parse(message.body) as RealtimeEvent;

      if (event && typeof event.type === 'string') {
        this.emit(event);
      }
    } catch {
      // Un aviso malformado no debe interrumpir la conexión ni la vista.
    }
  }

  private emit(event: RealtimeEvent): void {
    this.eventsSubject.next(event);
  }
}

/**
 * Ejecuta `handler` cada vez que llega un aviso que afecta a `domain`, hasta que se
 * destruye el componente o servicio que lo registró. Debe llamarse en un contexto de
 * inyección (constructor o inicializador de campo).
 */
export function onRealtimeChange(
  domain: RealtimeDomain,
  handler: (event: RealtimeEvent) => void,
): void {
  inject(RealtimeService)
    .events$.pipe(
      filter((event) => affectsRealtimeDomain(event, domain)),
      takeUntilDestroyed(),
    )
    .subscribe(handler);
}
