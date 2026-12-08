import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Encabezado estándar de página: título, descripción y acciones principales
 * (proyectadas como contenido). Mantiene la misma jerarquía en todos los módulos.
 */
@Component({
  selector: 'app-page-header',
  templateUrl: './page-header.html',
  styleUrl: './page-header.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly subtitle = input('');
}
