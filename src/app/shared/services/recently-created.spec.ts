import { TestBed } from '@angular/core/testing';

import { RecentlyCreated } from './recently-created';

describe('RecentlyCreated', () => {
  it('recuerda lo creado por lista, del más nuevo al más antiguo y sin duplicados', () => {
    const recent = TestBed.inject(RecentlyCreated);

    recent.add('employees', 'e1');
    recent.add('employees', 'e2');
    recent.add('employees', 'e1');
    recent.add('documents', 'd1');

    expect(recent.ids('employees')).toEqual(['e1', 'e2']);
    expect(recent.ids('documents')).toEqual(['d1']);
    expect(recent.has('onboarding', 'e1')).toBe(false);
  });

  it('conserva la información al recargar la página (sessionStorage)', () => {
    TestBed.inject(RecentlyCreated).add('onboarding', 'p1');

    TestBed.resetTestingModule();

    expect(TestBed.inject(RecentlyCreated).ids('onboarding')).toEqual(['p1']);
  });
});
