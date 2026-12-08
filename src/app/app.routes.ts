import type { Routes } from '@angular/router';
import type { Type } from '@angular/core';

import { authGuard, changePasswordGuard, roleGuard } from './core/auth/auth.guard';
import { Layout } from './layout/layout';
import { NAV_ITEMS, type SectionPath } from './layout/nav-items';
import { ChangePassword } from './pages/change-password/change-password';
import { Employees } from './pages/employees/employees';
import { Events } from './pages/events/events';
import { Home } from './pages/home/home';
import { HrRequests } from './pages/hr-requests/hr-requests';
import { KnowledgeBase } from './pages/knowledge-base/knowledge-base';
import { Login } from './pages/login/login';
import { Notifications } from './pages/notifications/notifications';
import { Offboarding } from './pages/offboarding/offboarding';
import { Onboarding } from './pages/onboarding/onboarding';
import { Profile } from './pages/profile/profile';

/**
 * Página de cada sección del menú. Al ser un `Record<SectionPath, …>`, agregar una
 * sección en `nav-items.ts` sin su página es un error de compilación.
 */
const SECTION_PAGES: Record<SectionPath, Type<unknown>> = {
  '': Home,
  employees: Employees,
  onboarding: Onboarding,
  offboarding: Offboarding,
  'knowledge-base': KnowledgeBase,
  'hr-requests': HrRequests,
  events: Events,
};

export const routes: Routes = [
  {
    path: 'change-password',
    component: ChangePassword,
    canActivate: [changePasswordGuard],
    title: 'Cambiar contraseña | PIGCO',
  },
  {
    path: 'login',
    component: Login,
    title: 'Iniciar sesión | PIGCO',
  },
  {
    path: '',
    component: Layout,
    canActivate: [authGuard],
    children: [
      ...NAV_ITEMS.map(({ path, title, icon, roles }) => ({
        path,
        pathMatch: 'full' as const,
        component: SECTION_PAGES[path],
        title: `${title} | PIGCO`,
        // Las secciones restringidas por rol se protegen también por URL.
        ...(roles ? { canActivate: [roleGuard] } : {}),
        data: { title, icon, ...(roles ? { roles } : {}) },
      })),
      // Accesible desde "Editar perfil" en el menú del avatar, sin entrada en el menú lateral.
      {
        path: 'profile',
        pathMatch: 'full' as const,
        component: Profile,
        title: 'Editar perfil | PIGCO',
        data: { title: 'Editar perfil', icon: 'bi-pencil' },
      },
      // Accesible desde la campana del encabezado, sin entrada en el menú lateral.
      {
        path: 'notifications',
        pathMatch: 'full' as const,
        component: Notifications,
        title: 'Notificaciones | PIGCO',
        data: { title: 'Notificaciones', icon: 'bi-bell' },
      },
    ],
  },
  { path: '**', redirectTo: 'login' },
];
