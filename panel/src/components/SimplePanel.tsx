import React, { useCallback, useMemo, useState } from 'react';
import { dateTimeFormat, formattedValueToString, getValueFormat, GrafanaTheme2, PanelProps } from '@grafana/data';
import { css } from '@emotion/css';
import { useStyles2, useTheme2 } from '@grafana/ui';
import { PanelDataErrorView } from '@grafana/runtime';
import { SimpleOptions } from '../types';
import { extractSeries, nearestIndex, Series, seriesStats } from '../lib/series';
import { areaPath, linePath, linearScale, niceTicks, padExtent } from '../lib/scale';
import { useForecast } from '../ai/useForecast';
import { describeForecast } from '../ai/insight';

export const DEVELOPER_CREDIT = 'Developed by Samet Kaan Karakaçan (2022502147) – MIS 233, Fall 2026';

interface Props extends PanelProps<SimpleOptions> {}

interface Pin {
  name: string;
  t: number;
  v: number;
}

const HEADER = 22;
const LINE = 18;

const getStyles = (theme: GrafanaTheme2) => ({
  wrapper: css`
    position: relative;
    font-family: ${theme.typography.fontFamily};
    font-size: ${theme.typography.bodySmall.fontSize};
    color: ${theme.colors.text.primary};
    overflow: hidden;
  `,
  header: css`
    display: flex;
    align-items: center;
    gap: 8px;
    height: ${HEADER}px;
    padding: 0 4px;
  `,
  credit: css`
    flex: 0 1 auto;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: ${theme.colors.text.secondary};
    font-weight: ${theme.typography.fontWeightMedium};
  `,
  legend: css`
    display: flex;
    gap: 10px;
    margin-left: auto;
    overflow: hidden;
    white-space: nowrap;
  `,
  legendItem: css`
    display: inline-flex;
    align-items: center;
    gap: 4px;
    cursor: pointer;
    background: none;
    border: none;
    padding: 0;
    color: ${theme.colors.text.primary};
    font-size: inherit;
    &:hover {
      text-decoration: underline;
    }
  `,
  swatch: css`
    width: 10px;
    height: 10px;
    border-radius: 2px;
    display: inline-block;
  `,
  footerLine: css`
    height: ${LINE}px;
    line-height: ${LINE}px;
    padding: 0 4px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: ${theme.colors.text.secondary};
  `,
  tooltip: css`
    position: absolute;
    pointer-events: none;
    background: ${theme.colors.background.secondary};
    border: 1px solid ${theme.colors.border.medium};
    border-radius: ${theme.shape.radius.default};
    box-shadow: ${theme.shadows.z2};
    padding: 6px 8px;
    min-width: 140px;
    z-index: 10;
  `,
  tooltipRow: css`
    display: flex;
    gap: 6px;
    align-items: center;
    white-space: nowrap;
  `,
  clearButton: css`
    background: none;
    border: 1px solid ${theme.colors.border.medium};
    border-radius: ${theme.shape.radius.default};
    color: ${theme.colors.text.secondary};
    font-size: inherit;
    padding: 0 6px;
    cursor: pointer;
  `,
  message: css`
    padding: 8px;
    color: ${theme.colors.text.secondary};
  `,
});

const makeFormatter = (unit?: string, decimals?: number) => {
  const fmt = getValueFormat(unit || 'none');
  return (v: number) => formattedValueToString(fmt(v, decimals));
};

export const SimplePanel: React.FC<Props> = ({ options, data, width, height, fieldConfig, id, timeZone }) => {
  const theme = useTheme2();
  const styles = useStyles2(getStyles);

  const allSeries = useMemo(() => extractSeries(data.series), [data.series]);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [hover, setHover] = useState<{ px: number; py: number } | null>(null);
  const [pins, setPins] = useState<Pin[]>([]);

  const visible = useMemo(() => allSeries.filter((s) => !hidden.has(s.name)), [allSeries, hidden]);
  const primary: Series | undefined = visible[0];
  const ai = useForecast(options.aiEnabled ? primary : undefined, options.aiHorizon, options.aiSensitivity);

  const toggleSeries = useCallback((name: string) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  }, []);

  const credit = (
    <div data-testid="developer-credit" className={styles.credit} title={DEVELOPER_CREDIT}>
      {DEVELOPER_CREDIT}
    </div>
  );

  if (data.series.length === 0) {
    return (
      <div className={styles.wrapper} style={{ width, height }}>
        <div className={styles.header}>{credit}</div>
        <PanelDataErrorView fieldConfig={fieldConfig} panelId={id} data={data} />
      </div>
    );
  }

  if (allSeries.length === 0) {
    return (
      <div className={styles.wrapper} style={{ width, height }}>
        <div className={styles.header}>{credit}</div>
        <div className={styles.message}>
          This panel needs time series data: a query that returns a time field and at least one number field.
        </div>
      </div>
    );
  }

  // ---------- layout (responsive) ----------
  const compact = width < 420 || height < 200;
  const showLegend = options.showLegend && !compact;
  const showStats = options.showStats && !compact;
  const showAiLine = options.aiEnabled && height >= 150;
  const footerLines = (showStats ? 1 : 0) + (showAiLine ? 1 : 0);
  const margin = { top: 6, right: 12, bottom: height < 140 ? 6 : 20, left: compact ? 40 : 56 };
  // a few pixels of slack so the last footer line is never clipped by the panel edge
  const chartH = Math.max(20, height - HEADER - footerLines * LINE - 6);
  const plotW = Math.max(10, width - margin.left - margin.right);
  const plotH = Math.max(10, chartH - margin.top - margin.bottom);

  const palette = theme.visualization.palette;
  const colorOf = (s: Series) => {
    const i = allSeries.indexOf(s);
    return i === 0
      ? theme.visualization.getColorByName(options.color)
      : theme.visualization.getColorByName(palette[i % palette.length]);
  };
  const thresholdColor = theme.visualization.getColorByName(options.thresholdColor);
  const anomalyColor = theme.colors.error.main;
  const forecastColor = theme.colors.warning.main;

  const fmt = makeFormatter(primary?.unit, primary?.decimals);
  const forecastResult = options.aiEnabled ? ai.result : undefined;

  // ---------- scales ----------
  let tMin = Infinity;
  let tMax = -Infinity;
  let vMin = Infinity;
  let vMax = -Infinity;
  for (const s of visible) {
    if (s.times.length) {
      tMin = Math.min(tMin, s.times[0]);
      tMax = Math.max(tMax, s.times[s.times.length - 1]);
    }
    for (const v of s.values) {
      if (v !== null) {
        vMin = Math.min(vMin, v);
        vMax = Math.max(vMax, v);
      }
    }
  }
  if (forecastResult) {
    tMax = Math.max(tMax, forecastResult.times[forecastResult.times.length - 1]);
    // A wide uncertainty band must not squash the real data: the axis may grow by at
    // most half the data range; the rest of the band is clipped at the plot edge.
    const span = Number.isFinite(vMax - vMin) ? vMax - vMin || Math.abs(vMax) || 1 : 1;
    const lows = options.aiShowBand ? forecastResult.lower : forecastResult.mean;
    const highs = options.aiShowBand ? forecastResult.upper : forecastResult.mean;
    vMin = Math.min(vMin, Math.max(Math.min(...lows), vMin - span * 0.5));
    vMax = Math.max(vMax, Math.min(Math.max(...highs), vMax + span * 0.5));
  }
  if (options.thresholdEnabled) {
    vMin = Math.min(vMin, options.threshold);
    vMax = Math.max(vMax, options.threshold);
  }
  if (options.mode !== 'line' && vMin > 0) {
    vMin = 0; // bars and areas read better from zero
  }
  const hasData = Number.isFinite(tMin) && Number.isFinite(vMin);
  const x = linearScale(hasData ? [tMin, tMax] : [0, 1], [0, plotW]);
  const y = linearScale(hasData ? padExtent(vMin, vMax, 0.06) : [0, 1], [plotH, 0]);
  const yTicks = niceTicks(y.domain[0], y.domain[1], Math.max(2, Math.floor(plotH / 40)));
  const xTickCount = Math.max(2, Math.floor(plotW / 110));
  const xTicks = Array.from(
    { length: xTickCount + 1 },
    (_, i) => x.domain[0] + ((x.domain[1] - x.domain[0]) * i) / xTickCount
  );
  const timeSpan = x.domain[1] - x.domain[0];
  const timeFormat = timeSpan > 2 * 86400000 ? 'MM-DD HH:mm' : timeSpan > 5 * 60000 ? 'HH:mm' : 'HH:mm:ss';
  const fmtTime = (t: number) => dateTimeFormat(t, { format: timeFormat, timeZone });
  const fmtTimeLong = (t: number) => dateTimeFormat(t, { format: 'YYYY-MM-DD HH:mm:ss', timeZone });

  // ---------- interaction ----------
  const hoverT = hover ? x.invert(hover.px) : undefined;
  const hoverRows =
    hoverT === undefined
      ? []
      : visible
          .map((s) => {
            const i = nearestIndex(s.times, hoverT);
            return i >= 0 ? { s, t: s.times[i], v: s.values[i] } : undefined;
          })
          .filter((r): r is { s: Series; t: number; v: number | null } => !!r);
  const snapT = hoverRows[0]?.t ?? hoverT;
  let hoverForecast: number | undefined;
  if (forecastResult && hoverT !== undefined && primary && hoverT > primary.times[primary.times.length - 1]) {
    const fi = nearestIndex(forecastResult.times, hoverT);
    hoverForecast = fi;
  }

  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHover({ px: e.clientX - r.left, py: e.clientY - r.top });
  };

  const onClick = (e: React.MouseEvent<SVGRectElement>) => {
    if (!primary) {
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const t = x.invert(e.clientX - r.left);
    const i = nearestIndex(primary.times, t);
    const v = primary.values[i];
    if (i < 0 || v === null) {
      return;
    }
    const pt = primary.times[i];
    setPins((prev) =>
      prev.some((p) => p.name === primary.name && p.t === pt)
        ? prev.filter((p) => !(p.name === primary.name && p.t === pt))
        : [...prev, { name: primary.name, t: pt, v }]
    );
  };

  // ---------- drawing ----------
  const barGroupW = primary ? Math.max(1, (plotW / Math.max(1, primary.times.length)) * 0.8) : 1;
  const barW = Math.max(1, barGroupW / Math.max(1, visible.length));

  const seriesElements = visible.map((s, si) => {
    const color = colorOf(s);
    const xs = s.times.map((t) => x(t));
    const ys = s.values.map((v) => (v === null ? null : y(v)));
    const baseline = y(Math.max(y.domain[0], Math.min(0, y.domain[1])));
    return (
      <g key={s.name}>
        {options.mode === 'bars' &&
          s.values.map((v, i) =>
            v === null ? null : (
              <rect
                key={i}
                x={xs[i] - barGroupW / 2 + si * barW}
                y={Math.min(y(v), baseline)}
                width={barW}
                height={Math.max(1, Math.abs(baseline - y(v)))}
                fill={options.thresholdEnabled && v > options.threshold ? thresholdColor : color}
                opacity={0.85}
              />
            )
          )}
        {options.mode === 'area' && <path d={areaPath(xs, ys, baseline)} fill={color} opacity={0.18} />}
        {options.mode !== 'bars' && (
          <path
            d={linePath(xs, ys)}
            fill="none"
            stroke={color}
            strokeWidth={options.lineWidth}
            strokeLinejoin="round"
          />
        )}
        {options.mode !== 'bars' &&
          s.values.map((v, i) => {
            if (v === null) {
              return null;
            }
            const above = options.thresholdEnabled && v > options.threshold;
            if (!above && !options.showPoints) {
              return null;
            }
            return <circle key={i} cx={xs[i]} cy={y(v)} r={above ? 3 : 2.5} fill={above ? thresholdColor : color} />;
          })}
      </g>
    );
  });

  let aiElements: React.ReactNode = null;
  if (forecastResult && primary) {
    const lastI = primary.values.length - 1;
    const lastV = primary.values[lastI];
    const fx = [x(primary.times[lastI]), ...forecastResult.times.map((t) => x(t))];
    const anchor = lastV ?? forecastResult.mean[0];
    const mean = [anchor, ...forecastResult.mean].map((v) => y(v));
    const up = [anchor, ...forecastResult.upper].map((v) => y(v));
    const lo = [anchor, ...forecastResult.lower].map((v) => y(v));
    const band =
      'M' +
      fx.map((px, i) => `${px.toFixed(1)},${up[i].toFixed(1)}`).join('L') +
      'L' +
      fx
        .map((px, i) => `${px.toFixed(1)},${lo[i].toFixed(1)}`)
        .reverse()
        .join('L') +
      'Z';
    aiElements = (
      <g data-testid="ai-overlay">
        {options.aiShowBand && <path d={band} fill={forecastColor} opacity={0.15} />}
        <path d={linePath(fx, mean)} fill="none" stroke={forecastColor} strokeWidth={2} strokeDasharray="6 4" />
        {forecastResult.anomalies.map((i) => {
          const v = primary.values[i];
          return v === null || primary.times[i] === undefined ? null : (
            <g key={`a${i}`}>
              <circle cx={x(primary.times[i])} cy={y(v)} r={7} fill="none" stroke={anomalyColor} strokeWidth={2} />
              <circle cx={x(primary.times[i])} cy={y(v)} r={2.5} fill={anomalyColor} />
            </g>
          );
        })}
      </g>
    );
  }

  const stats = primary ? seriesStats(primary.values) : undefined;
  let aiText = '';
  if (options.aiEnabled) {
    if (!primary) {
      aiText = 'AI: no visible series';
    } else if (ai.result && stats) {
      const anomalyTimes = ai.result.anomalies.map((i) => primary.times[i]).filter((t) => t !== undefined);
      aiText =
        describeForecast(ai.result, stats.last, fmt, fmtTime, anomalyTimes) +
        ` · ${ai.result.members} nets, ${ai.result.trainMs} ms`;
    } else if (ai.failure) {
      aiText = `AI: ${ai.failure}`;
    } else {
      aiText = `AI: training on ${primary.values.length} points in your browser…`;
    }
  }

  const tooltipLeft = hover ? Math.min(hover.px + margin.left + 14, width - 190) : 0;
  const tooltipTop = hover ? Math.min(hover.py + HEADER + 10, height - 90) : 0;

  return (
    <div className={styles.wrapper} style={{ width, height }} onMouseLeave={() => setHover(null)}>
      <div className={styles.header}>
        {credit}
        {pins.length > 0 && (
          <button className={styles.clearButton} onClick={() => setPins([])} title="Remove all pinned points">
            Clear pins ({pins.length})
          </button>
        )}
        {showLegend && (
          <div className={styles.legend}>
            {allSeries.map((s) => (
              <button
                key={s.name}
                className={styles.legendItem}
                onClick={() => toggleSeries(s.name)}
                style={{ opacity: hidden.has(s.name) ? 0.4 : 1 }}
                title="Click to show / hide"
              >
                <span className={styles.swatch} style={{ background: colorOf(s) }} />
                {s.name}
              </button>
            ))}
            {forecastResult && (
              <span className={styles.legendItem}>
                <span className={styles.swatch} style={{ background: forecastColor }} />
                AI forecast
              </span>
            )}
          </div>
        )}
      </div>

      <svg width={width} height={chartH} role="img" aria-label="Time series chart">
        <defs>
          <clipPath id={`plot-clip-${id}`}>
            <rect x={-8} y={-8} width={plotW + 16} height={plotH + 16} />
          </clipPath>
        </defs>
        <g transform={`translate(${margin.left},${margin.top})`}>
          {yTicks.map((t) => (
            <g key={`y${t}`}>
              <line x1={0} x2={plotW} y1={y(t)} y2={y(t)} stroke={theme.colors.border.weak} />
              <text x={-6} y={y(t)} dy="0.32em" textAnchor="end" fill={theme.colors.text.secondary} fontSize={11}>
                {fmt(t)}
              </text>
            </g>
          ))}
          {margin.bottom > 10 &&
            xTicks.map((t, i) => (
              <text
                key={`x${i}`}
                x={x(t)}
                y={plotH + 14}
                textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'}
                fill={theme.colors.text.secondary}
                fontSize={11}
              >
                {fmtTime(t)}
              </text>
            ))}
          {options.thresholdEnabled && (
            <line
              x1={0}
              x2={plotW}
              y1={y(options.threshold)}
              y2={y(options.threshold)}
              stroke={thresholdColor}
              strokeDasharray="4 3"
            />
          )}
          <g clipPath={`url(#plot-clip-${id})`}>
            {seriesElements}
            {aiElements}
          </g>
          {pins.map((p) => (
            <g key={`${p.name}${p.t}`}>
              <circle
                cx={x(p.t)}
                cy={y(p.v)}
                r={5}
                fill={theme.colors.background.primary}
                stroke={theme.colors.text.primary}
                strokeWidth={2}
              />
              <text
                x={x(p.t)}
                y={y(p.v) - 10}
                textAnchor="middle"
                fill={theme.colors.text.primary}
                fontSize={11}
                fontWeight={600}
              >
                {fmt(p.v)}
              </text>
            </g>
          ))}
          {hover && snapT !== undefined && (
            <line
              x1={x(snapT)}
              x2={x(snapT)}
              y1={0}
              y2={plotH}
              stroke={theme.colors.text.secondary}
              strokeDasharray="2 2"
            />
          )}
          <rect
            data-testid="chart-overlay"
            x={0}
            y={0}
            width={plotW}
            height={plotH}
            fill="transparent"
            style={{ cursor: 'crosshair' }}
            onMouseMove={onMove}
            onClick={onClick}
          />
        </g>
      </svg>

      {hover && hoverRows.length > 0 && (
        <div className={styles.tooltip} style={{ left: tooltipLeft, top: tooltipTop }}>
          <div style={{ marginBottom: 4, color: theme.colors.text.secondary }}>{fmtTimeLong(hoverRows[0].t)}</div>
          {hoverRows.map((r) => (
            <div className={styles.tooltipRow} key={r.s.name}>
              <span className={styles.swatch} style={{ background: colorOf(r.s) }} />
              <span>{r.s.name}</span>
              <strong style={{ marginLeft: 'auto' }}>
                {r.v === null ? '–' : makeFormatter(r.s.unit, r.s.decimals)(r.v)}
              </strong>
            </div>
          ))}
          {hoverForecast !== undefined && forecastResult && (
            <div className={styles.tooltipRow}>
              <span className={styles.swatch} style={{ background: forecastColor }} />
              <span>AI forecast</span>
              <strong style={{ marginLeft: 'auto' }}>
                {fmt(forecastResult.mean[hoverForecast])} ±{' '}
                {fmt((forecastResult.upper[hoverForecast] - forecastResult.lower[hoverForecast]) / 2)}
              </strong>
            </div>
          )}
          <div style={{ marginTop: 4, color: theme.colors.text.secondary }}>Click to pin a point</div>
        </div>
      )}

      {showStats && stats && (
        <div className={styles.footerLine} data-testid="stats-line">
          {primary?.name}: min <strong>{fmt(stats.min)}</strong> · max <strong>{fmt(stats.max)}</strong> · mean{' '}
          <strong>{fmt(stats.mean)}</strong> · last <strong>{fmt(stats.last)}</strong>
          {options.note ? ` · ${options.note}` : ''}
        </div>
      )}
      {showAiLine && (
        <div className={styles.footerLine} data-testid="ai-line" title={aiText}>
          {aiText}
        </div>
      )}
    </div>
  );
};
