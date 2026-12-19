import React, { useMemo } from 'react';
import { formattedValueToString, getValueFormat, GrafanaTheme2, PanelProps } from '@grafana/data';
import { css } from '@emotion/css';
import { useStyles2, useTheme2 } from '@grafana/ui';
import { GaugeOptions } from '../types';
import { extractSeries } from '../series';
import { arcPath, fraction, level, reduce } from '../gauge';

export const DEVELOPER_CREDIT = 'Developed by Samet Kaan Karakaçan (2022502147) – MIS 233, Fall 2026';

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
    padding: 0 4px 4px;
  `,
  row: css`
    flex: 1;
    display: flex;
    justify-content: space-around;
    align-items: center;
    min-height: 0;
  `,
  muted: css`
    color: ${theme.colors.text.secondary};
    padding: 8px;
  `,
});

export const GaugePanel: React.FC<PanelProps<GaugeOptions>> = ({ data, width, height, options }) => {
  const theme = useTheme2();
  const styles = useStyles2(getStyles);
  const series = useMemo(
    () => extractSeries(data.series).slice(0, options.maxGauges),
    [data.series, options.maxGauges]
  );

  const colors = {
    ok: theme.colors.success.main,
    warning: theme.colors.warning.main,
    critical: theme.colors.error.main,
  };
  const gaugeW = series.length ? width / series.length : width;
  const bodyH = Math.max(40, height - 22);
  const sparkH = options.showSparkline && bodyH > 140 ? 26 : 0;
  const size = Math.max(40, Math.min(gaugeW - 12, (bodyH - sparkH - 22) * 1.15));
  const r = size * 0.4;
  const stroke = Math.max(6, size * 0.09);
  const cx = size / 2;
  const cy = size * 0.5;

  return (
    <div className={styles.wrapper} style={{ width, height }}>
      <div className={styles.credit} data-testid="developer-credit" title={DEVELOPER_CREDIT}>
        {DEVELOPER_CREDIT}
      </div>
      {series.length === 0 ? (
        <div className={styles.muted}>No time series in the query result.</div>
      ) : (
        <div className={styles.row}>
          {series.map((s) => {
            const v = reduce(s.values, options.reducer);
            const fmt = getValueFormat(s.unit || 'none');
            const text = v === undefined ? '–' : formattedValueToString(fmt(v, s.decimals ?? 1));
            const f = v === undefined ? 0 : fraction(v, options.min, options.max);
            const lvl = v === undefined ? 'ok' : level(v, options.warning, options.critical);
            const fw = fraction(options.warning, options.min, options.max);
            const fc = fraction(options.critical, options.min, options.max);
            const recent = s.values.filter((x): x is number => x !== null).slice(-60);
            const sMin = Math.min(...recent);
            const sSpan = Math.max(...recent) - sMin || 1;
            const sparkW = Math.min(size, gaugeW - 16);
            return (
              <div key={s.name} style={{ textAlign: 'center', width: gaugeW }} data-testid="gauge" data-level={lvl}>
                <svg width={size} height={size * 0.82} role="img" aria-label={`${s.name}: ${text}`}>
                  {/* threshold bands on the outer edge */}
                  <path
                    d={arcPath(cx, cy, r + stroke, 0, fw)}
                    stroke={colors.ok}
                    strokeWidth={3}
                    fill="none"
                    opacity={0.7}
                  />
                  <path
                    d={arcPath(cx, cy, r + stroke, fw, fc)}
                    stroke={colors.warning}
                    strokeWidth={3}
                    fill="none"
                    opacity={0.7}
                  />
                  <path
                    d={arcPath(cx, cy, r + stroke, fc, 1)}
                    stroke={colors.critical}
                    strokeWidth={3}
                    fill="none"
                    opacity={0.7}
                  />
                  {/* track and value */}
                  <path
                    d={arcPath(cx, cy, r, 0, 1)}
                    stroke={theme.colors.border.medium}
                    strokeWidth={stroke}
                    fill="none"
                    strokeLinecap="round"
                  />
                  {f > 0.001 && (
                    <path
                      d={arcPath(cx, cy, r, 0, f)}
                      stroke={colors[lvl]}
                      strokeWidth={stroke}
                      fill="none"
                      strokeLinecap="round"
                    />
                  )}
                  <text
                    x={cx}
                    y={cy + size * 0.05}
                    textAnchor="middle"
                    fontSize={Math.max(11, Math.min(size * 0.16, (r * 1.55) / (text.length * 0.58)))}
                    fontWeight={600}
                    fill={theme.colors.text.primary}
                  >
                    {text}
                  </text>
                  <text
                    x={cx}
                    y={cy + size * 0.2}
                    textAnchor="middle"
                    fontSize={Math.max(10, size * 0.07)}
                    fill={theme.colors.text.secondary}
                  >
                    {options.reducer}
                  </text>
                </svg>
                <div
                  style={{
                    fontSize: 12,
                    color: theme.colors.text.secondary,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {s.name}
                </div>
                {sparkH > 0 && recent.length > 1 && (
                  <svg width={sparkW} height={sparkH} aria-hidden>
                    <path
                      d={recent
                        .map(
                          (x, i) =>
                            `${i ? 'L' : 'M'}${((i / (recent.length - 1)) * sparkW).toFixed(1)},${(sparkH - 2 - ((x - sMin) / sSpan) * (sparkH - 4)).toFixed(1)}`
                        )
                        .join('')}
                      fill="none"
                      stroke={colors[lvl]}
                      strokeWidth={1.5}
                    />
                  </svg>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
