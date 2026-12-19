import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { FieldType, getDefaultTimeRange, LoadingState, toDataFrame } from '@grafana/data';
import { SimplePanel, DEVELOPER_CREDIT } from './SimplePanel';
import { defaultOptions } from '../types';

jest.mock('@grafana/runtime', () => ({
  PanelDataErrorView: () => <div>No data</div>,
}));

const baseProps: any = {
  id: 1,
  width: 800,
  height: 400,
  options: { ...defaultOptions },
  fieldConfig: { defaults: {}, overrides: [] },
  timeRange: getDefaultTimeRange(),
  timeZone: 'utc',
  title: 'Test',
  transparent: false,
  renderCounter: 0,
  replaceVariables: (s: string) => s,
  onOptionsChange: jest.fn(),
  onFieldConfigChange: jest.fn(),
  onChangeTimeRange: jest.fn(),
  eventBus: {} as any,
};

const makeFrame = (n = 120) =>
  toDataFrame({
    fields: [
      {
        name: 'time',
        type: FieldType.time,
        values: Array.from({ length: n }, (_, i) => 1_700_000_000_000 + i * 10_000),
      },
      { name: 'cpu', type: FieldType.number, values: Array.from({ length: n }, (_, i) => 50 + 20 * Math.sin(i / 8)) },
    ],
  });

const dataOf = (series: any[]) => ({ series, state: LoadingState.Done, timeRange: getDefaultTimeRange() });

describe('SimplePanel', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('shows the developer name when there is data', () => {
    render(<SimplePanel {...baseProps} data={dataOf([makeFrame()])} />);
    expect(screen.getByTestId('developer-credit')).toHaveTextContent('Samet Kaan Karakaçan');
  });

  it('still shows the developer name when there is no data', () => {
    render(<SimplePanel {...baseProps} data={dataOf([])} />);
    expect(screen.getByText(DEVELOPER_CREDIT)).toBeInTheDocument();
  });

  it('renders statistics of the query result', () => {
    render(<SimplePanel {...baseProps} data={dataOf([makeFrame()])} />);
    expect(screen.getByTestId('stats-line')).toHaveTextContent(/min .* max .* mean .* last/);
  });

  it('trains the AI model and draws the forecast overlay', () => {
    render(<SimplePanel {...baseProps} data={dataOf([makeFrame()])} />);
    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(screen.getByTestId('ai-overlay')).toBeInTheDocument();
    expect(screen.getByTestId('ai-line')).toHaveTextContent(/naive baseline/);
  });

  it('pins a point on click and clears pins', () => {
    render(
      <SimplePanel {...baseProps} options={{ ...defaultOptions, aiEnabled: false }} data={dataOf([makeFrame()])} />
    );
    fireEvent.click(screen.getByTestId('chart-overlay'), { clientX: 100, clientY: 50 });
    const clear = screen.getByText(/Clear pins \(1\)/);
    fireEvent.click(clear);
    expect(screen.queryByText(/Clear pins/)).not.toBeInTheDocument();
  });

  it('hides a series when its legend item is clicked', () => {
    render(
      <SimplePanel {...baseProps} options={{ ...defaultOptions, aiEnabled: false }} data={dataOf([makeFrame()])} />
    );
    fireEvent.click(screen.getByRole('button', { name: /cpu/ }));
    expect(screen.queryByTestId('stats-line')).not.toBeInTheDocument();
  });
});
