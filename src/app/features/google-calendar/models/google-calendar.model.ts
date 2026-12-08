export interface GoogleCalendarStatus {
  connected: boolean;
  googleEmail?: string | null;
}

export interface GoogleCalendarAuthorizationUrl {
  authorizationUrl: string;
}

/** Evento leído del calendario de Google y normalizado por el backend. */
export interface GoogleCalendarEvent {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  allDay: boolean;
  description?: string | null;
  location?: string | null;
  htmlLink?: string | null;
}

/** Respuesta del endpoint de lectura. `error` indica fallo remoto, nunca de PIGCO. */
export interface GoogleCalendarEventsResponse {
  connected: boolean;
  error: boolean;
  events: GoogleCalendarEvent[];
}
