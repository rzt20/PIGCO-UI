import type { UserRole } from '@features/employees/models/employee.model';

/** Secciones de la aplicación; cada una debe tener su página en `app.routes.ts`. */
// Notificaciones vive fuera del menú lateral (solo se abre desde la campana).
export type SectionPath =
  '' | 'employees' | 'onboarding' | 'knowledge-base' | 'hr-requests' | 'events' | 'offboarding';

export interface NavItem {
  path: SectionPath;
  title: string;
  icon: string;
  exact: boolean;
  roles?: UserRole[];
}

export const NAV_ITEMS: NavItem[] = [
  { path: '', title: 'Inicio', icon: 'bi-house-door', exact: true },
  {
    path: 'employees',
    title: 'Empleados',
    icon: 'bi-people',
    exact: false,
    roles: ['HUMAN_CAPITAL'],
  },
  { path: 'onboarding', title: 'Incorporaciones', icon: 'bi-clipboard-check', exact: false },
  { path: 'knowledge-base', title: 'Base de conocimiento', icon: 'bi-folder2-open', exact: false },
  {
    path: 'hr-requests',
    title: 'Solicitudes de Capital Humano (CCHH)',
    icon: 'bi-file-earmark-text',
    exact: false,
  },
  { path: 'events', title: 'Eventos', icon: 'bi-calendar-event', exact: false },
  {
    path: 'offboarding',
    title: 'Bajas',
    icon: 'bi-person-dash',
    exact: false,
    roles: ['HUMAN_CAPITAL'],
  },
];
