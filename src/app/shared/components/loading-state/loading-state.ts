import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Indicador de carga de una sección completa, anunciado a lectores de pantalla. */
@Component({
  selector: 'app-loading-state',
  templateUrl: './loading-state.html',
  styleUrl: './loading-state.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoadingState {
  readonly message = input('Cargando...');
  readonly framed = input(true);
}
