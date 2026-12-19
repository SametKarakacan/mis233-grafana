import React, { useEffect, useMemo, useRef, useState } from 'react';
import { dateTimeFormat, formattedValueToString, getValueFormat, GrafanaTheme2, PanelProps } from '@grafana/data';
import { css } from '@emotion/css';
import { useStyles2, useTheme2 } from '@grafana/ui';
import { InsightOptions } from '../types';
import { extractSeries } from '../series';
import { buildInsight, Insight } from '../insight';

export const DEVELOPER_CREDIT = 'Developed by Samet Kaan Karakaçan (2022502147) – MIS 233, Fall 2026';

const MIN_INTERVAL_MS = 4000;

const getStyles = (theme: GrafanaTheme2) => ({
  wrapper: css`
    display: flex;
    flex-direction: column;
    font-family: ${theme.typography.fontFamily};
    color: ${theme.colors.text.primary};
    overflow: hidden;
  `,
  credit: css`
    font-size: ${theme.typography.bodySmall.fontSize};
    color: ${theme.colors.text.secondary};
    font-weight: ${theme.typography.fontWeightMedium};
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    padding: 0 4px 6px;
  `,
  grid: css`
    flex: 1;
    display: grid;
    gap: 8px;
    min-height: 0;
  `,
  card: css`
    background: ${theme.colors.background.secondary};
    border: 1px solid ${theme.colors.border.weak};
    border-radius: ${theme.shape.radius.default};
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    overflow: hidden;
  `,
  name: css`
    font-size: ${theme.typography.bodySmall.fontSize};
    color: ${theme.colors.text.secondary};
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  `,
  big: css`
    font-size: 26px;
    font-weight: ${theme.typography.fontWeightMedium};
    line-height: 1.2;
  `,
  row: css`
    font-size: ${theme.typography.bodySmall.fontSize};
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  `,
  muted: css`
    color: ${theme.colors.text.secondary};
  `,
});

const fmtFor = (unit?: string, decimals?: number) => {
  const f = getValueFormat(unit || 'none');
  return (v: number) => formattedValueToString(f(v, decimals));
};
const pct = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)}%`;

function Sparkline({
  values,
  color,
  width,
  height,
}: {
  values: number[];
  color: string;
  width: number;
  height: number;
}) {
  if (values.length < 2) {
    return null;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const d = values
    .map(
      (v, i) =>
        `${i ? 'L' : 'M'}${((i / (values.length - 1)) * width).toFixed(1)},${(height - ((v - min) / span) * height).toFixed(1)}`
    )
    .join('');
  return (
    <svg width={width} height={height} aria-hidden>
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} />
    </svg>
  );
}

export const InsightPanel: React.FC<PanelProps<InsightOptions>> = ({ data, width, height, options, timeZone }) => {
  const theme = useTheme2();
  const styles = useStyles2(getStyles);
  const series = useMemo(() => extractSeries(data.series).slice(0, options.maxCards), [data.series, options.maxCards]);
  const [insights, setInsights] = useState<{ sig: string; items: Insight[] }>({ sig: '', items: [] });
  const lastRun = useRef(0);

  const sig = series
    .map((s) => [s.name, s.values.length, s.times[s.times.length - 1], s.values[s.values.length - 1]].join('|'))
    .concat([String(options.horizon), String(options.sensitivity)])
    .join(';');

  // Training runs off the render path and at most every few seconds (live data).
  useEffect(() => {
    const wait = Math.max(16, lastRun.current + MIN_INTERVAL_MS - Date.now());
    const timer = setTimeout(() => {
      lastRun.current = Date.now();
      const items = series
        .map((s) => buildInsight(s, options.horizon, options.sensitivity))
        .filter((x): x is Insight => !!x);
      setInsights({ sig, items });
    }, wait);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const cols = Math.max(1, Math.min(insights.items.length || 1, Math.floor(width / 220)));
  const rows = Math.ceil((insights.items.length || 1) / cols);
  const good = theme.colors.success.text;
  const bad = theme.colors.error.text;

  return (
    <div className={styles.wrapper} style={{ width, height }}>
      <div className={styles.credit} data-testid="developer-credit" title={DEVELOPER_CREDIT}>
        {DEVELOPER_CREDIT}
      </div>
      {series.length === 0 ? (
        <div className={styles.muted}>No time series in the query result.</div>
      ) : insights.items.length === 0 ? (
        <div className={styles.muted}>AI: training on {series.length} series in your browser…</div>
      ) : (
        <div
          className={styles.grid}
          style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}
        >
          {insights.items.map((it) => {
            const fmt = fmtFor(it.unit, it.decimals);
            const arrow =
              it.forecastChange === undefined
                ? ''
                : Math.abs(it.forecastChange) < 0.01
                  ? '→'
                  : it.forecastChange > 0
                    ? '↗'
                    : '↘';
            return (
              <div className={styles.card} key={it.name} data-testid="insight-card">
                <div className={styles.name}>{it.name}</div>
                <div className={styles.big}>{fmt(it.last)}</div>
                <div className={styles.row}>
                  <span className={styles.muted}>vs. mean </span>
                  <span style={{ color: it.vsMean >= 0 ? good : bad }}>{pct(it.vsMean)}</span>
                </div>
                {it.failure ? (
                  <div className={`${styles.row} ${styles.muted}`}>AI: {it.failure}</div>
                ) : (
                  <>
                    <div className={styles.row}>
                      <span className={styles.muted}>AI forecast </span>
                      {arrow} {fmt(it.forecastEnd!)}{' '}
                      <span className={styles.muted}>± {fmt(it.forecastHalfWidth!)}</span>
                    </div>
                    <div className={styles.row}>
                      <span className={styles.muted}>Anomalies </span>
                      <span style={{ color: it.anomalies ? bad : good }}>{it.anomalies}</span>
                      {it.lastAnomaly !== undefined && (
                        <span className={styles.muted}>
                          {' '}
                          · last {dateTimeFormat(it.lastAnomaly, { format: 'HH:mm:ss', timeZone })}
                        </span>
                      )}
                    </div>
                    {options.showQuality && it.quality !== undefined && (
                      <div
                        className={styles.row}
                        title="One-step error on the held-out last 20 % vs. the naive forecast"
                      >
                        <span className={styles.muted}>Model vs naive </span>
                        <span style={{ color: it.quality > 0 ? good : bad }}>{pct(it.quality)}</span>
                      </div>
                    )}
                  </>
                )}
                <div style={{ marginTop: 'auto' }}>
                  <Sparkline
                    values={it.recent}
                    color={theme.colors.primary.text}
                    width={Math.max(40, width / cols - 30)}
                    height={24}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
