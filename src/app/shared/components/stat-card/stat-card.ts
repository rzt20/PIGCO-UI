import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Tone } from '@shared/utils';

/**
 * Indicador de resumen (KPI): icono, etiqueta y valor. Es informativo, no un
 * enlace, por eso no reacciona al cursor.
 */
@Component({
  selector: 'app-stat-card',
  templateUrl: './stat-card.html',
  styleUrl: './stat-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatCard {
  readonly label = input.required<string>();
  readonly value = input.required<number | string>();
  readonly icon = input('bi-bar-chart');
  readonly tone = input<Tone>('primary');
  readonly hint = input('');
  /** Color del texto de la pista; 'muted' (por defecto) la deja neutra. */
  readonly hintTone = input<Tone | 'muted'>('muted');

  protected readonly chipClass = computed(() => `icon-chip icon-chip-${this.tone()}`);

  protected readonly hintClass = computed(() => {
    const tone = this.hintTone();

    return tone === 'muted' ? 'stat-card-hint' : `stat-card-hint stat-card-hint-${tone}`;
  });
}
