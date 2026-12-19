import React, { useEffect, useState } from 'react';
import { Combobox, ComboboxOption, InlineField, InlineFieldRow, Input, RadioButtonGroup } from '@grafana/ui';
import { QueryEditorProps, SelectableValue } from '@grafana/data';
import { DataSource } from '../datasource';
import { DEFAULT_QUERY, LiveDataSourceOptions, LiveQuery, MetricInfo, QueryMode, Transform } from '../types';

type Props = QueryEditorProps<DataSource, LiveQuery, LiveDataSourceOptions>;

const MODES: Array<SelectableValue<QueryMode>> = [
  { label: 'REST (JSON)', value: 'rest', description: 'History for the dashboard time range' },
  { label: 'CSV', value: 'csv', description: 'Same history, downloaded and parsed as CSV' },
  { label: 'Live (WebSocket)', value: 'live', description: 'Streams new points every interval' },
  { label: 'Mock', value: 'mock', description: 'Generated in the browser, no server needed' },
];

const TRANSFORMS: Array<ComboboxOption<Transform>> = [
  { label: 'None', value: 'none' },
  { label: 'Moving average', value: 'movingAverage' },
  { label: 'Rate / s', value: 'rate' },
];

type FormatOption = NonNullable<LiveQuery['format']>;
const FORMATS: Array<SelectableValue<FormatOption>> = [
  { label: 'Time series', value: 'timeseries' },
  { label: 'Table', value: 'table' },
];

const FALLBACK_METRICS: MetricInfo[] = [{ name: 'cpu' }, { name: 'temperature' }, { name: 'requests' }];

export function QueryEditor({ query, onChange, onRunQuery, datasource }: Props) {
  const q = { ...DEFAULT_QUERY, ...query } as LiveQuery;
  const [metrics, setMetrics] = useState<MetricInfo[]>(FALLBACK_METRICS);
  const [metricsError, setMetricsError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    datasource
      .getMetrics()
      .then((m) => !cancelled && (setMetrics(m), setMetricsError(undefined)))
      .catch((e: Error) => !cancelled && setMetricsError(e.message));
    return () => {
      cancelled = true;
    };
  }, [datasource]);

  const update = (patch: Partial<LiveQuery>, run = true) => {
    onChange({ ...q, ...patch });
    if (run) {
      onRunQuery();
    }
  };
  const num = (v: string, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };

  const metricOptions: Array<ComboboxOption<string>> = metrics.map((m) => ({
    label: m.name,
    value: m.name,
    description: m.description,
  }));
  if (q.metric && !metrics.some((m) => m.name === q.metric)) {
    metricOptions.push({ label: q.metric, value: q.metric });
  }

  return (
    <div>
      <InlineFieldRow>
        <InlineField label="Mode" labelWidth={12}>
          <RadioButtonGroup options={MODES} value={q.mode} onChange={(mode) => update({ mode })} />
        </InlineField>
      </InlineFieldRow>
      <InlineFieldRow>
        <InlineField
          label="Metric"
          labelWidth={12}
          tooltip="Loaded from GET /api/metrics. You can also type a dashboard variable such as $metric."
          invalid={!!metricsError && q.mode !== 'mock'}
          error={metricsError ? `Could not load metrics: ${metricsError}` : undefined}
        >
          <Combobox
            width={24}
            options={metricOptions}
            value={q.metric}
            createCustomValue
            onChange={(v) => update({ metric: v.value })}
          />
        </InlineField>
        <InlineField label="Transform" labelWidth={12}>
          <Combobox
            width={20}
            options={TRANSFORMS}
            value={q.transform}
            onChange={(v) => update({ transform: v.value })}
          />
        </InlineField>
        {q.transform === 'movingAverage' && (
          <InlineField label="Window" labelWidth={10} tooltip="Number of points to average">
            <Input
              type="number"
              width={8}
              min={1}
              defaultValue={q.window}
              onBlur={(e) => update({ window: num(e.currentTarget.value, 5) })}
            />
          </InlineField>
        )}
      </InlineFieldRow>
      <InlineFieldRow>
        {q.mode === 'live' ? (
          <>
            <InlineField
              label="Interval (ms)"
              labelWidth={12}
              tooltip="How often the server pushes a point (250–10000)"
            >
              <Input
                type="number"
                width={10}
                defaultValue={q.interval}
                onBlur={(e) => update({ interval: num(e.currentTarget.value, 1000) })}
              />
            </InlineField>
            <InlineField label="Buffer" labelWidth={10} tooltip="Points kept in the browser">
              <Input
                type="number"
                width={10}
                defaultValue={q.buffer}
                onBlur={(e) => update({ buffer: num(e.currentTarget.value, 300) })}
              />
            </InlineField>
          </>
        ) : (
          <InlineField label="Points" labelWidth={12} tooltip="Resolution requested for the time range (max 5000)">
            <Input
              type="number"
              width={10}
              defaultValue={q.points}
              onBlur={(e) => update({ points: num(e.currentTarget.value, 300) })}
            />
          </InlineField>
        )}
        <InlineField label="Format" labelWidth={10}>
          <RadioButtonGroup<FormatOption>
            options={FORMATS}
            value={q.format}
            onChange={(format) => update({ format })}
          />
        </InlineField>
        <InlineField label="Alias" labelWidth={8} tooltip="Series name; dashboard variables are allowed">
          <Input
            width={18}
            placeholder={q.metric}
            defaultValue={q.alias}
            onBlur={(e) => update({ alias: e.currentTarget.value || undefined })}
          />
        </InlineField>
      </InlineFieldRow>
    </div>
  );
}
