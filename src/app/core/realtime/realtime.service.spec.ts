import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@core/auth/auth.service';
import { environment } from '@env/environment';
import type { RealtimeEvent } from './realtime-event.model';
import { REALTIME_WEBSOCKET_FACTORY, RealtimeService } from './realtime.service';

/** WebSocket mínimo para recorrer el protocolo STOMP sin abrir una conexión real. */
class FakeWebSocket {
  static current: FakeWebSocket | null = null;

  readyState = 1;
  binaryType = '';
  readonly url: string;
  readonly sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: unknown) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.current = this;
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = 3;
    this.onclose?.({});
  }

  emit(frame: string): void {
    this.onmessage?.({ data: frame });
  }
}

function socketOrThrow(): FakeWebSocket {
  const socket = FakeWebSocket.current;
  if (!socket) {
    throw new Error('No se creó el WebSocket');
  }
  return socket;
}

function frames(socket: FakeWebSocket): string[] {
  return socket.sent.join('').split('\0');
}

describe('RealtimeService', () => {
  let service: RealtimeService;
  let token: string | null;
  let mustChangePassword: boolean;
  let endSession: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    TestBed.resetTestingModule();
    FakeWebSocket.current = null;
    token = 'jwt-token';
    mustChangePassword = false;
    endSession = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: {
            getToken: () => token,
            getCurrentUser: () => ({
              fullName: 'Laura Gutiérrez',
              email: 'laura.gutierrez@pigco.com',
              role: 'COLLABORATOR',
              mustChangePassword,
            }),
            endSession,
          },
        },
        {
          provide: REALTIME_WEBSOCKET_FACTORY,
          useValue: (url: string) => new FakeWebSocket(url) as unknown as WebSocket,
        },
      ],
    });

    service = TestBed.inject(RealtimeService);
  });

  afterEach(() => {
    service.disconnect();
  });

  it('envía el JWT en CONNECT, escucha la cola del usuario y emite los avisos', async () => {
    const received: RealtimeEvent[] = [];
    const subscription = service.events$.subscribe((event) => received.push(event));

    service.connect();
    await vi.waitFor(() => expect(FakeWebSocket.current).not.toBeNull());

    const socket = socketOrThrow();
    expect(socket.url).toBe(environment.wsUrl);

    const connectFrame = frames(socket).find((frame) => frame.startsWith('CONNECT\n'));
    expect(connectFrame).toContain('Authorization:Bearer jwt-token');

    socket.emit('CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0');

    const subscribeFrame = frames(socket).find((frame) => frame.startsWith('SUBSCRIBE\n'));
    expect(subscribeFrame).toContain('destination:/user/queue/pigco-events');
    // La primera conexión no invalida las vistas: ya cargan sus datos al crearse.
    expect(received).toEqual([]);

    const subscriptionId = /^id:(.*)$/m.exec(subscribeFrame ?? '')?.[1] ?? '';
    const event: RealtimeEvent = {
      type: 'HR_REQUEST_APPROVED',
      resourceId: '42',
      occurredAt: '2026-11-26T10:00:00Z',
    };
    socket.emit(
      `MESSAGE\ndestination:/user/queue/pigco-events\nsubscription:${subscriptionId}\ncontent-type:application/json\n\n${JSON.stringify(event)}\0`,
    );

    expect(received).toEqual([event]);

    subscription.unsubscribe();
  });

  it('no abre la conexión sin token o cuando falta cambiar la contraseña', () => {
    token = null;
    service.connect();
    expect(FakeWebSocket.current).toBeNull();

    token = 'jwt-token';
    mustChangePassword = true;
    service.connect();
    expect(FakeWebSocket.current).toBeNull();
  });

  it('cierra la sesión si el broker rechaza el JWT', async () => {
    service.connect();
    await vi.waitFor(() => expect(FakeWebSocket.current).not.toBeNull());
    const socket = socketOrThrow();

    socket.emit('CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0');
    socket.emit('ERROR\nmessage:Unauthorized\n\n\0');

    expect(endSession).toHaveBeenCalledWith('unauthorized');
    expect(frames(socket).some((frame) => frame.startsWith('DISCONNECT\n'))).toBe(true);
  });

  it('al reconectar usa el token vigente y avisa para que las vistas recarguen', async () => {
    vi.useFakeTimers();
    try {
      const received: RealtimeEvent[] = [];
      const subscription = service.events$.subscribe((event) => received.push(event));

      service.connect();
      await vi.advanceTimersByTimeAsync(0);
      const first = socketOrThrow();
      first.emit('CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0');

      token = 'jwt-renovado';
      first.close();
      await vi.advanceTimersByTimeAsync(5_000);

      const second = socketOrThrow();
      expect(second).not.toBe(first);
      const connectFrame = frames(second).find((frame) => frame.startsWith('CONNECT\n'));
      expect(connectFrame).toContain('Authorization:Bearer jwt-renovado');

      second.emit('CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0');
      expect(received.map((event) => event.type)).toEqual(['RECONNECTED']);

      subscription.unsubscribe();
    } finally {
      vi.useRealTimers();
    }
  });
});
