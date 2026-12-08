import { Injectable, signal } from '@angular/core';

/** Listas que recuerdan lo creado en la sesión para mostrarlo al principio. */
export type RecentListKey = 'employees' | 'onboarding' | 'documents';

const STORAGE_KEY = 'pigco.recentlyCreated';
/** Solo importa lo último: se recuerdan pocos elementos por lista. */
const MAX_PER_LIST = 20;

type RecentState = Partial<Record<RecentListKey, string[]>>;

/**
 * Recuerda los elementos creados durante la sesión (más reciente primero) para
 * mostrarlos al inicio de su lista, aunque el backend devuelva otro orden.
 *
 * Se guarda en `sessionStorage`: sobrevive a recargar la página, pero no se comparte
 * entre pestañas ni dura más allá de la sesión del navegador. Cuando el backend
 * entregue `createdAt` (y pagine por esa fecha), el orden queda garantizado siempre.
 */
@Injectable({ providedIn: 'root' })
export class RecentlyCreated {
  private readonly state = signal<RecentState>(this.read());

  /** Ids recientes de la lista, del más nuevo al más antiguo. */
  ids(list: RecentListKey): string[] {
    return this.state()[list] ?? [];
  }

  has(list: RecentListKey, id: string): boolean {
    return this.ids(list).includes(id);
  }

  add(list: RecentListKey, id: string): void {
    this.state.update((state) => ({
      ...state,
      [list]: [id, ...(state[list] ?? []).filter((existing) => existing !== id)].slice(
        0,
        MAX_PER_LIST,
      ),
    }));
    this.write();
  }

  private read(): RecentState {
    try {
      return JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '{}') as RecentState;
    } catch {
      return {};
    }
  }

  private write(): void {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(this.state()));
    } catch {
      // Sin almacenamiento disponible (modo privado, cuota): el orden vale en memoria.
    }
  }
}
