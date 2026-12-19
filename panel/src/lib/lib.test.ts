import { FieldType, toDataFrame } from '@grafana/data';
import { extractSeries, nearestIndex, seriesStats } from './series';
import { areaPath, linePath, linearScale, niceTicks, padExtent } from './scale';

describe('series helpers', () => {
  it('extracts every numeric field as a sorted series', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: [3000, 1000, 2000] },
        { name: 'a', type: FieldType.number, values: [3, 1, 2] },
        { name: 'b', type: FieldType.number, values: [30, null, 20] },
        { name: 'label', type: FieldType.string, values: ['x', 'y', 'z'] },
      ],
    });
    const s = extractSeries([frame]);
    expect(s.map((x) => x.name)).toEqual(['a', 'b']);
    expect(s[0].times).toEqual([1000, 2000, 3000]);
    expect(s[0].values).toEqual([1, 2, 3]);
    expect(s[1].values).toEqual([null, 20, 30]);
  });

  it('ignores frames without a time field', () => {
    const frame = toDataFrame({ fields: [{ name: 'a', type: FieldType.number, values: [1] }] });
    expect(extractSeries([frame])).toEqual([]);
  });

  it('computes stats while skipping nulls', () => {
    expect(seriesStats([1, null, 3, 2])).toEqual({ min: 1, max: 3, mean: 2, last: 2, count: 3 });
    expect(seriesStats([null])).toBeUndefined();
  });

  it('finds the nearest index', () => {
    expect(nearestIndex([0, 10, 20], 14)).toBe(1);
    expect(nearestIndex([0, 10, 20], 16)).toBe(2);
    expect(nearestIndex([], 1)).toBe(-1);
  });
});

describe('scale helpers', () => {
  it('maps and inverts', () => {
    const s = linearScale([0, 10], [0, 100]);
    expect(s(5)).toBe(50);
    expect(s.invert(25)).toBe(2.5);
  });

  it('produces nice ticks', () => {
    expect(niceTicks(0, 100, 5)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(niceTicks(0.1, 0.9, 4)).toEqual([0.2, 0.4, 0.6000000000000001, 0.8]);
  });

  it('pads extents', () => {
    expect(padExtent(0, 10, 0.1)).toEqual([-1, 11]);
  });

  it('breaks lines and areas at gaps', () => {
    expect(linePath([0, 1, 2, 3], [0, null, 2, 3])).toBe('M0.0,0.0M2.0,2.0L3.0,3.0');
    expect(areaPath([0, 1], [5, 6], 10)).toBe('M0.0,10.0L0.0,5.0L1.0,6.0L1.0,10.0Z');
  });
});
