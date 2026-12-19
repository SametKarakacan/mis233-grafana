import { DataSourceJsonData } from '@grafana/data';
import { DataQuery } from '@grafana/schema';

/**
 * How a query gets its data:
 *  - rest: JSON history from the REST API
 *  - csv:  the same history, downloaded and parsed as CSV
 *  - live: WebSocket stream (Grafana live/streaming panel updates)
 *  - mock: generated in the browser, works even when the server is down
 */
export type QueryMode = 'rest' | 'csv' | 'live' | 'mock';

export type Transform = 'none' | 'movingAverage' | 'rate';

export interface LiveQuery extends DataQuery {
  mode: QueryMode;
  metric: string;
  /** REST/CSV: number of points to request for the dashboard time range. */
  points?: number;
  /** Optional post-processing done in the plugin. */
  transform?: Transform;
  /** Window size for the moving average. */
  window?: number;
  /** Live: interval between pushed points (ms). */
  interval?: number;
  /** Live: how many points to keep in the browser. */
  buffer?: number;
  /** Result shape. */
  format?: 'timeseries' | 'table';
  /** Series display name. Supports dashboard variables. */
  alias?: string;
}

export const DEFAULT_QUERY: Partial<LiveQuery> = {
  mode: 'rest',
  metric: 'cpu',
  points: 300,
  transform: 'none',
  window: 5,
  interval: 1000,
  buffer: 300,
  format: 'timeseries',
};

/** Options configured for each data source instance (Connections → Data sources). */
export interface LiveDataSourceOptions extends DataSourceJsonData {
  /** Base URL of the REST API, as reachable from the browser. */
  apiUrl?: string;
  /** WebSocket URL of the live endpoint. */
  wsUrl?: string;
  /** Request timeout for REST calls (ms). */
  timeoutMs?: number;
}

export const DEFAULT_API_URL = 'http://localhost:8080';
export const DEFAULT_WS_URL = 'ws://localhost:8080/live';

export interface MetricInfo {
  name: string;
  unit?: string;
  description?: string;
}

/** Shape of GET /api/series (JSON). */
export interface SeriesResponse {
  metric: string;
  unit?: string;
  points: Array<[number, number | null]>;
}

/** Messages pushed by the WebSocket endpoint. */
export type LiveMessage =
  | { type: 'snapshot'; metric: string; unit?: string; points: Array<[number, number]> }
  | { type: 'point'; metric: string; time: number; value: number }
  | { type: 'error'; error: string };
