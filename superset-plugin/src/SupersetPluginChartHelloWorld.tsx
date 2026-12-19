/**
 * Superset chart plugin for the MIS 233 final project.
 * Developed by Samet Kaan Karakaçan (2022502147).
 *
 * Generated with `yo @superset-ui/superset` (regular chart), then replaced the
 * JSON dump of the template with a horizontal bar chart of the first metric.
 * Class names are prefixed with "sk-" because Superset's global Bootstrap CSS
 * already styles `.row` and `.label`, which broke the grid layout.
 */
import React from 'react';
import { styled } from '@superset-ui/core';
import {
  SupersetPluginChartHelloWorldProps,
  SupersetPluginChartHelloWorldStylesProps,
} from './types';

export const DEVELOPER_CREDIT =
  'Developed by Samet Kaan Karakaçan (2022502147) – MIS 233, Fall 2026';

const MAX_BARS = 15;

const Styles = styled.div<SupersetPluginChartHelloWorldStylesProps>`
  padding: ${({ theme }) => theme.gridUnit * 3}px;
  height: ${({ height }) => height}px;
  width: ${({ width }) => width}px;
  overflow: auto;
  box-sizing: border-box;

  .sk-credit {
    font-size: ${({ theme }) => theme.typography.sizes.s}px;
    color: ${({ theme }) => theme.colors.grayscale.base};
    margin-bottom: ${({ theme }) => theme.gridUnit * 2}px;
  }

  h3 {
    margin-top: 0;
    margin-bottom: ${({ theme }) => theme.gridUnit * 3}px;
    font-size: ${({ theme, headerFontSize }) =>
      theme.typography.sizes[headerFontSize]}px;
    font-weight: ${({ theme, boldText }) =>
      theme.typography.weights[boldText ? 'bold' : 'normal']};
  }

  .sk-row {
    display: grid;
    grid-template-columns: minmax(80px, 30%) 1fr auto;
    align-items: center;
    gap: ${({ theme }) => theme.gridUnit * 2}px;
    margin-bottom: ${({ theme }) => theme.gridUnit}px;
    font-size: ${({ theme }) => theme.typography.sizes.s}px;
  }

  .sk-label {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .sk-track {
    background: ${({ theme }) => theme.colors.grayscale.light3};
    border-radius: ${({ theme }) => theme.gridUnit}px;
    height: ${({ theme }) => theme.gridUnit * 4}px;
  }

  .sk-bar {
    background: ${({ theme }) => theme.colors.primary.base};
    border-radius: ${({ theme }) => theme.gridUnit}px;
    height: 100%;
  }

  .sk-value {
    font-variant-numeric: tabular-nums;
  }
`;

type Row = Record<string, unknown>;

/** Picks the first numeric column as the value and joins the others as the label. */
export function toBars(rows: Row[]): Array<{ label: string; value: number }> {
  if (rows.length === 0) {
    return [];
  }
  const keys = Object.keys(rows[0]);
  const valueKey = keys.find(k =>
    rows.every(r => r[k] === null || typeof r[k] === 'number'),
  );
  if (!valueKey) {
    return [];
  }
  const labelKeys = keys.filter(k => k !== valueKey);
  return rows.slice(0, MAX_BARS).map((r, i) => ({
    label:
      labelKeys.map(k => String(r[k])).join(' · ') || `${valueKey} ${i + 1}`,
    value: Number(r[valueKey]) || 0,
  }));
}

export default function SupersetPluginChartHelloWorld(
  props: SupersetPluginChartHelloWorldProps,
) {
  const { data, height, width, headerText, boldText, headerFontSize } = props;
  const rows = data as unknown as Row[];
  const bars = toBars(rows);
  const max = Math.max(1e-9, ...bars.map(b => Math.abs(b.value)));

  return (
    <Styles
      boldText={boldText}
      headerFontSize={headerFontSize}
      height={height}
      width={width}
    >
      <div className="sk-credit">{DEVELOPER_CREDIT}</div>
      <h3>{headerText}</h3>
      {bars.length > 0 ? (
        bars.map(b => (
          <div className="sk-row" key={b.label}>
            <span className="sk-label" title={b.label}>
              {b.label}
            </span>
            <div className="sk-track">
              <div
                className="sk-bar"
                style={{ width: `${(Math.abs(b.value) / max) * 100}%` }}
              />
            </div>
            <span className="sk-value">{b.value.toLocaleString()}</span>
          </div>
        ))
      ) : (
        <pre>{JSON.stringify(rows.slice(0, 20), null, 2)}</pre>
      )}
    </Styles>
  );
}
