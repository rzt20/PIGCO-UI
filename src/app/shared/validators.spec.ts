import { FormControl, FormGroup } from '@angular/forms';

import {
  EMAIL_PATTERN,
  endNotBeforeStart,
  noEdgeWhitespace,
  notBlank,
  notInPast,
  toIsoDate,
} from './validators';
import { getInitials } from './utils';

describe('validadores compartidos', () => {
  it('notBlank rechaza solo espacios y deja el vacío a Validators.required', () => {
    expect(notBlank(new FormControl('   ', { nonNullable: true }))).toEqual({ required: true });
    expect(notBlank(new FormControl('', { nonNullable: true }))).toBeNull();
    expect(notBlank(new FormControl('Hola', { nonNullable: true }))).toBeNull();
  });

  it('noEdgeWhitespace rechaza espacios al inicio o al final', () => {
    expect(noEdgeWhitespace(new FormControl(' Ana', { nonNullable: true }))).toEqual({
      edgeWhitespace: true,
    });
    expect(noEdgeWhitespace(new FormControl('Ana López', { nonNullable: true }))).toBeNull();
  });

  it('EMAIL_PATTERN exige dominio con extensión', () => {
    expect(EMAIL_PATTERN.test('ana@pigco.com')).toBe(true);
    expect(EMAIL_PATTERN.test('ana@pigco')).toBe(false);
  });

  it('notInPast rechaza fechas anteriores a `getToday()` y acepta esa fecha o el vacío', () => {
    const control = (value: string): FormControl<string> =>
      new FormControl(value, { nonNullable: true });
    const today = '2026-06-15';
    const validator = notInPast(() => today);

    expect(validator(control('2000-01-01'))).toEqual({ pastDate: true });
    expect(validator(control(today))).toBeNull();
    expect(validator(control('9999-12-31'))).toBeNull();
    expect(validator(control(''))).toBeNull();
  });

  it('toIsoDate convierte una fecha local a `yyyy-MM-dd`', () => {
    expect(toIsoDate(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(toIsoDate(new Date(2026, 10, 25))).toBe('2026-11-25');
  });

  it('endNotBeforeStart acepta el mismo día y rechaza un fin anterior al inicio', () => {
    const group = (startDate: string, endDate: string): FormGroup =>
      new FormGroup({
        startDate: new FormControl(startDate, { nonNullable: true }),
        endDate: new FormControl(endDate, { nonNullable: true }),
      });

    expect(endNotBeforeStart(group('2026-12-10', '2026-12-10'))).toBeNull();
    expect(endNotBeforeStart(group('2026-12-10', '2026-12-12'))).toBeNull();
    expect(endNotBeforeStart(group('2026-12-10', '2026-12-09'))).toEqual({ endBeforeStart: true });
    expect(endNotBeforeStart(group('', '2026-12-09'))).toBeNull();
  });
});

describe('getInitials', () => {
  it('toma la inicial de las dos primeras palabras', () => {
    expect(getInitials('  laura   gutiérrez ramos ')).toBe('LG');
    expect(getInitials('Luis')).toBe('L');
    expect(getInitials(null)).toBe('');
  });
});
