import React from 'react';
import { render, screen } from '@testing-library/react';
import { FieldType, getDefaultTimeRange, LoadingState, toDataFrame } from '@grafana/data';
import { GaugePanel } from './GaugePanel';
import { defaultOptions } from '../types';

const props = (series: any[]): any => ({
  width: 600,
  height: 260,
  options: defaultOptions,
  data: { series, state: LoadingState.Done, timeRange: getDefaultTimeRange() },
});

describe('GaugePanel', () => {
  it('shows the developer name without data', () => {
    render(<GaugePanel {...props([])} />);
    expect(screen.getByTestId('developer-credit')).toHaveTextContent('Samet Kaan Karakaçan');
  });

  it('colors the gauge by threshold', () => {
    const frame = toDataFrame({
      fields: [
        { name: 'time', type: FieldType.time, values: [1, 2, 3] },
        { name: 'cpu', type: FieldType.number, values: [10, 50, 95] },
      ],
    });
    render(<GaugePanel {...props([frame])} />);
    expect(screen.getByTestId('gauge').getAttribute('data-level')).toBe('critical');
  });
});
