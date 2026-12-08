import { registerLocaleData } from '@angular/common';
import localeEsMx from '@angular/common/locales/es-MX';
import { beforeEach } from 'vitest';

registerLocaleData(localeEsMx);

// RecentlyCreated guarda en sessionStorage lo creado en la sesión: cada prueba empieza limpia.
beforeEach(() => {
  try {
    sessionStorage.clear();
  } catch {
    // Entorno sin almacenamiento: no hay nada que limpiar.
  }
});
