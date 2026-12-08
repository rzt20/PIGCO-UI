import { formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  LOCALE_ID,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ActivatedRoute,
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter } from 'rxjs';
import { NAV_ITEMS } from './nav-items';
import { NotificationBell } from './components/notification-bell/notification-bell';
import { UserMenu } from './components/user-menu/user-menu';
import { AuthService } from '@core/auth/auth.service';
import { RealtimeService } from '@core/realtime/realtime.service';
import { SessionExpiryWatcher } from '@core/auth/session';

/** Sección activa (sale del `data` de la ruta) que se muestra en el encabezado. */
interface CurrentSection {
  title: string;
  icon: string;
  isHome: boolean;
}

const HOME_SECTION: CurrentSection = { title: 'Inicio', icon: 'bi-house-door', isHome: true };

@Component({
  selector: 'app-layout',
  imports: [NotificationBell, RouterLink, RouterLinkActive, RouterOutlet, UserMenu],
  templateUrl: './layout.html',
  styleUrl: './layout.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'closeMobileMenu()',
  },
})
export class Layout {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** Menú contraído (solo escritorio). */
  protected readonly collapsed = signal(false);

  /** Menú abierto como panel deslizable (solo pantallas pequeñas). */
  protected readonly mobileMenuOpen = signal(false);

  protected readonly currentSection = signal<CurrentSection>(this.readSection());

  /** Fecha de hoy en el idioma de la aplicación (p. ej. "lunes, 3 de marzo de 2026"). */
  protected readonly todayLabel = formatDate(
    new Date(),
    "EEEE, d 'de' MMMM 'de' y",
    inject(LOCALE_ID),
  );

  protected readonly currentUser = this.authService.getCurrentUser();

  /** Entradas del menú visibles para el rol de la sesión actual. */
  protected readonly navItems = NAV_ITEMS.filter(
    (item) => !item.roles || (this.currentUser && item.roles.includes(this.currentUser.role)),
  );

  constructor() {
    // La conexión en tiempo real vive mientras haya sesión (Layout es el shell autenticado).
    const realtime = inject(RealtimeService);
    const destroyRef = inject(DestroyRef);
    realtime.connect();
    destroyRef.onDestroy(() => realtime.disconnect());

    // Mientras se muestra la aplicación, la sesión se cierra sola al vencer el token.
    const sessionExpiry = inject(SessionExpiryWatcher);
    sessionExpiry.start();
    destroyRef.onDestroy(() => sessionExpiry.stop());

    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => {
        this.currentSection.set(this.readSection());
        // Al elegir una sección en el móvil, el panel se cierra para mostrar la página.
        this.mobileMenuOpen.set(false);
      });
  }

  protected toggleSidebar(): void {
    this.collapsed.update((value) => !value);
  }

  protected toggleMobileMenu(): void {
    this.mobileMenuOpen.update((value) => !value);
  }

  protected closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  /** Lee el título y el icono de la ruta hija activa (definidos en app.routes.ts). */
  private readSection(): CurrentSection {
    let route = this.route;

    while (route.firstChild) {
      route = route.firstChild;
    }

    const data = route.snapshot?.data as { title?: string; icon?: string } | undefined;

    if (!data?.title || route.snapshot.routeConfig?.path === '') {
      return HOME_SECTION;
    }

    return { title: data.title, icon: data.icon ?? 'bi-grid', isHome: false };
  }
}
