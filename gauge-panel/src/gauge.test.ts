import { arcPath, fraction, level, reduce } from './gauge';

describe('gauge helpers', () => {
  it('reduces values ignoring nulls', () => {
    const v = [1, null, 5, 3];
    expect(reduce(v, 'last')).toBe(3);
    expect(reduce(v, 'mean')).toBe(3);
    expect(reduce(v, 'max')).toBe(5);
    expect(reduce(v, 'min')).toBe(1);
    expect(reduce([null], 'last')).toBeUndefined();
  });

  it('clamps the fraction', () => {
    expect(fraction(50, 0, 100)).toBe(0.5);
    expect(fraction(150, 0, 100)).toBe(1);
    expect(fraction(-5, 0, 100)).toBe(0);
    expect(fraction(1, 5, 5)).toBe(0);
  });

  it('classifies levels', () => {
    expect(level(10, 70, 90)).toBe('ok');
    expect(level(75, 70, 90)).toBe('warning');
    expect(level(95, 70, 90)).toBe('critical');
  });

  it('builds arcs with the large-arc flag when needed', () => {
    expect(arcPath(50, 50, 40, 0, 1)).toContain(' 0 1 1 ');
    expect(arcPath(50, 50, 40, 0, 0.5)).toContain(' 0 0 1 ');
  });
});
