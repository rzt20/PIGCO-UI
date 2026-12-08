import { orderNewestFirst, sortByNewest, sortByOldest } from './utils';

interface Item {
  id: string;
  createdAt?: string;
}

const ids = (items: Item[]): string[] => items.map(({ id }) => id);

describe('orden "lo más nuevo primero"', () => {
  it('sortByNewest ordena por fecha de creación descendente', () => {
    const items = [
      { id: 'a', createdAt: '2026-11-01T10:00:00Z' },
      { id: 'b', createdAt: '2026-11-20T10:00:00Z' },
    ];

    expect(ids(sortByNewest(items))).toEqual(['b', 'a']);
  });

  it('sortByOldest ordena por fecha de creación ascendente', () => {
    const items = [
      { id: 'a', createdAt: '2026-11-01T10:00:00Z' },
      { id: 'b', createdAt: '2026-11-20T10:00:00Z' },
    ];

    expect(ids(sortByOldest(items))).toEqual(['a', 'b']);
  });

  it('pone primero lo creado en la sesión, del más nuevo al más antiguo', () => {
    const items: Item[] = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

    expect(ids(orderNewestFirst(items, ['c', 'b']))).toEqual(['c', 'b', 'a']);
  });

  it('usa createdAt cuando existe y respeta el orden del backend cuando no', () => {
    const items: Item[] = [
      { id: 'old', createdAt: '2026-11-01T10:00:00Z' },
      { id: 'new', createdAt: '2026-11-20T10:00:00Z' },
    ];
    const withoutDates: Item[] = [{ id: 'x' }, { id: 'y' }];

    expect(ids(orderNewestFirst(items))).toEqual(['new', 'old']);
    expect(ids(orderNewestFirst(withoutDates))).toEqual(['x', 'y']);
  });

  it('no modifica el arreglo original', () => {
    const items: Item[] = [{ id: 'a' }, { id: 'b' }];

    orderNewestFirst(items, ['b']);

    expect(ids(items)).toEqual(['a', 'b']);
  });
});
