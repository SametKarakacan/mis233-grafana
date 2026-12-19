import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { FieldType, getDefaultTimeRange, LoadingState, toDataFrame } from '@grafana/data';
import { InsightPanel } from './InsightPanel';
import { defaultOptions } from '../types';

const props = (series: any[]): any => ({
  id: 1,
  width: 800,
  height: 300,
  options: defaultOptions,
  data: { series, state: LoadingState.Done, timeRange: getDefaultTimeRange() },
  fieldConfig: { defaults: {}, overrides: [] },
  timeRange: getDefaultTimeRange(),
  timeZone: 'utc',
});

const frame = toDataFrame({
  fields: [
    { name: 'time', type: FieldType.time, values: Array.from({ length: 150 }, (_, i) => i * 10_000) },
    { name: 'cpu', type: FieldType.number, values: Array.from({ length: 150 }, (_, i) => 50 + 20 * Math.sin(i / 9)) },
  ],
});

describe('InsightPanel', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('shows the developer name without data', () => {
    render(<InsightPanel {...props([])} />);
    expect(screen.getByTestId('developer-credit')).toHaveTextContent('Samet Kaan Karakaçan');
  });

  it('renders one AI card per series', () => {
    render(<InsightPanel {...props([frame])} />);
    act(() => {
      jest.advanceTimersByTime(100);
    });
    const cards = screen.getAllByTestId('insight-card');
    expect(cards).toHaveLength(1);
    expect(cards[0]).toHaveTextContent(/AI forecast/);
    expect(cards[0]).toHaveTextContent(/Model vs naive/);
  });
});
