import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Estado vacío: explica por qué no hay contenido y, si se proyecta, ofrece la
 * siguiente acción. `framed` lo envuelve en una tarjeta (por defecto) o lo deja
 * sin marco para usarlo dentro de otro contenedor.
 */
@Component({
  selector: 'app-empty-state',
  templateUrl: './empty-state.html',
  styleUrl: './empty-state.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmptyState {
  readonly icon = input('bi-inbox');
  readonly title = input.required<string>();
  readonly description = input('');
  readonly framed = input(true);
}
