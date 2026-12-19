import React, { ChangeEvent } from 'react';
import { Alert, InlineField, Input } from '@grafana/ui';
import { DataSourcePluginOptionsEditorProps } from '@grafana/data';
import { DEFAULT_API_URL, DEFAULT_WS_URL, LiveDataSourceOptions } from '../types';

interface Props extends DataSourcePluginOptionsEditorProps<LiveDataSourceOptions> {}

export const DEVELOPER_CREDIT = 'Developed by Samet Kaan Karakaçan (2022502147) – MIS 233, Fall 2026';

export function ConfigEditor({ onOptionsChange, options }: Props) {
  const { jsonData } = options;
  const set =
    (key: keyof LiveDataSourceOptions, asNumber = false) =>
    (event: ChangeEvent<HTMLInputElement>) => {
      const raw = event.target.value;
      onOptionsChange({
        ...options,
        jsonData: { ...jsonData, [key]: asNumber ? Number(raw) || undefined : raw },
      });
    };

  return (
    <>
      <Alert severity="info" title={DEVELOPER_CREDIT}>
        Reads history from a REST API (JSON or CSV) and live points from a WebSocket. The URLs are opened by your
        browser, so use addresses your browser can reach (with Docker: the published ports on localhost).
      </Alert>
      <InlineField
        label="REST API URL"
        labelWidth={18}
        tooltip="Base URL; the plugin calls /api/health, /api/metrics and /api/series"
      >
        <Input width={40} value={jsonData.apiUrl ?? ''} placeholder={DEFAULT_API_URL} onChange={set('apiUrl')} />
      </InlineField>
      <InlineField label="WebSocket URL" labelWidth={18} tooltip="Live endpoint; ?metric=…&interval=… is added">
        <Input width={40} value={jsonData.wsUrl ?? ''} placeholder={DEFAULT_WS_URL} onChange={set('wsUrl')} />
      </InlineField>
      <InlineField label="Timeout (ms)" labelWidth={18}>
        <Input
          width={12}
          type="number"
          value={jsonData.timeoutMs ?? ''}
          placeholder="5000"
          onChange={set('timeoutMs', true)}
        />
      </InlineField>
    </>
  );
}
