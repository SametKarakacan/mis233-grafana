import {
  CircularDataFrame,
  CoreApp,
  DataQueryRequest,
  DataQueryResponse,
  DataSourceApi,
  DataSourceInstanceSettings,
  FieldType,
  LoadingState,
  ScopedVars,
  TestDataSourceResponse,
} from '@grafana/data';
import { getTemplateSrv } from '@grafana/runtime';
import { from, merge, Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

import {
  DEFAULT_API_URL,
  DEFAULT_QUERY,
  DEFAULT_WS_URL,
  LiveDataSourceOptions,
  LiveMessage,
  LiveQuery,
  MetricInfo,
} from './types';
import { applyTransform, mockPoints, parseCsv, parseSeriesJson, seriesName, toFrame } from './transform';

/** Error with a message that is safe and useful to show in the panel. */
export class DataSourceError extends Error {}

const stripSlash = (u: string) => u.replace(/\/+$/, '');

export class DataSource extends DataSourceApi<LiveQuery, LiveDataSourceOptions> {
  readonly apiUrl: string;
  readonly wsUrl: string;
  readonly timeoutMs: number;

  constructor(instanceSettings: DataSourceInstanceSettings<LiveDataSourceOptions>) {
    super(instanceSettings);
    const json = instanceSettings.jsonData ?? {};
    this.apiUrl = stripSlash(json.apiUrl || DEFAULT_API_URL);
    this.wsUrl = json.wsUrl || DEFAULT_WS_URL;
    this.timeoutMs = json.timeoutMs || 5000;
  }

  getDefaultQuery(_: CoreApp): Partial<LiveQuery> {
    return DEFAULT_QUERY;
  }

  filterQuery(query: LiveQuery): boolean {
    return !query.hide && !!query.metric;
  }

  applyTemplateVariables(query: LiveQuery, scopedVars: ScopedVars): LiveQuery {
    const srv = getTemplateSrv();
    return {
      ...query,
      metric: srv.replace(query.metric, scopedVars),
      alias: query.alias ? srv.replace(query.alias, scopedVars) : query.alias,
    };
  }

  /**
   * Each target becomes its own observable; their responses are merged and keyed by refId.
   * REST/CSV/mock targets emit once, live targets keep emitting until the panel unsubscribes.
   */
  query(request: DataQueryRequest<LiveQuery>): Observable<DataQueryResponse> {
    const targets = request.targets
      .map((t) => ({ ...DEFAULT_QUERY, ...t }) as LiveQuery)
      .filter((t) => this.filterQuery(t))
      .map((t) => this.applyTemplateVariables(t, request.scopedVars));

    if (targets.length === 0) {
      return of({ data: [] });
    }

    const from_ = request.range.from.valueOf();
    const to = request.range.to.valueOf();
    const streams = targets.map((target) => {
      const key = `${request.requestId ?? 'q'}-${target.refId}`;
      const run: Observable<DataQueryResponse> =
        target.mode === 'live'
          ? this.stream(target, key)
          : from(this.fetchHistory(target, from_, to)).pipe(map((frame) => ({ data: [frame], key })));
      return run.pipe(
        catchError((err: unknown) =>
          of<DataQueryResponse>({
            data: [],
            key,
            state: LoadingState.Error,
            errors: [{ refId: target.refId, message: err instanceof Error ? err.message : String(err) }],
          })
        )
      );
    });
    return merge(...streams);
  }

  /** History for REST, CSV and mock modes. */
  async fetchHistory(query: LiveQuery, fromMs: number, toMs: number) {
    const points = Math.min(5000, Math.max(2, query.points ?? 300));
    if (query.mode === 'mock') {
      const raw = mockPoints(query.metric, fromMs, toMs, points);
      return toFrame(query, applyTransform(raw, query.transform, query.window));
    }
    const params = new URLSearchParams({
      metric: query.metric,
      from: String(fromMs),
      to: String(toMs),
      points: String(points),
    });
    if (query.mode === 'csv') {
      params.set('format', 'csv');
      const text = await this.request(`/api/series?${params}`, 'text');
      const raw = parseCsv(text as string);
      const unit = (await this.metricInfo(query.metric))?.unit;
      return toFrame(query, applyTransform(raw, query.transform, query.window), unit);
    }
    const body = parseSeriesJson(await this.request(`/api/series?${params}`, 'json'));
    return toFrame(query, applyTransform(body.points, query.transform, query.window), body.unit);
  }

  /** WebSocket stream → CircularDataFrame updates (Grafana streaming). */
  stream(query: LiveQuery, key: string): Observable<DataQueryResponse> {
    return new Observable<DataQueryResponse>((subscriber) => {
      const name = seriesName(query);
      const frame = new CircularDataFrame({ append: 'tail', capacity: Math.max(10, query.buffer ?? 300) });
      frame.refId = query.refId;
      frame.name = name;
      frame.addField({ name: 'time', type: FieldType.time });
      const valueField = frame.addField({ name, type: FieldType.number });
      const window: Array<number | null> = [];
      let previous: [number, number] | undefined;

      // Transforms are applied point by point so live data matches the REST result.
      const push = (t: number, v: number) => {
        let out: number | null = v;
        if (query.transform === 'movingAverage') {
          window.push(v);
          if (window.length > (query.window ?? 5)) {
            window.shift();
          }
          const vals = window.filter((x): x is number => x !== null);
          out = vals.reduce((a, b) => a + b, 0) / vals.length;
        } else if (query.transform === 'rate') {
          out = previous && t !== previous[0] ? ((v - previous[1]) / (t - previous[0])) * 1000 : null;
          previous = [t, v];
        }
        frame.add({ time: t, [name]: out });
      };

      const url = new URL(this.wsUrl);
      url.searchParams.set('metric', query.metric);
      url.searchParams.set('interval', String(query.interval ?? 1000));
      let socket: WebSocket;
      try {
        socket = new WebSocket(url.toString());
      } catch (e) {
        subscriber.error(new DataSourceError(`Invalid WebSocket URL "${this.wsUrl}"`));
        return undefined;
      }
      let opened = false;
      const emit = () => subscriber.next({ data: [frame], key, state: LoadingState.Streaming });

      socket.onopen = () => {
        opened = true;
      };
      socket.onmessage = (event) => {
        let msg: LiveMessage;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return; // ignore malformed frames
        }
        if (msg.type === 'error') {
          subscriber.error(new DataSourceError(msg.error));
          return;
        }
        if (msg.type === 'snapshot') {
          if (msg.unit && query.transform !== 'rate') {
            valueField.config.unit = msg.unit;
          }
          msg.points.forEach(([t, v]) => push(t, v));
        } else if (msg.type === 'point') {
          push(msg.time, msg.value);
        }
        emit();
      };
      socket.onerror = () => {
        if (!opened) {
          subscriber.error(
            new DataSourceError(
              `Could not connect to ${url.origin}${url.pathname}. Is the ws-server container running?`
            )
          );
        }
      };
      socket.onclose = (event) => {
        if (opened && !subscriber.closed) {
          subscriber.next({
            data: [frame],
            key,
            state: LoadingState.Error,
            errors: [
              {
                refId: query.refId,
                message: `Live connection closed (code ${event.code}). Refresh to reconnect.`,
              },
            ],
          });
          subscriber.complete();
        }
      };
      return () => {
        socket.onclose = null;
        socket.close();
      };
    });
  }

  /** GET with timeout and human-readable errors. */
  async request(path: string, as: 'json' | 'text'): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let res: Response;
    try {
      res = await fetch(`${this.apiUrl}${path}`, { signal: controller.signal });
    } catch (e) {
      const reason = controller.signal.aborted ? `timed out after ${this.timeoutMs} ms` : 'network error';
      throw new DataSourceError(`Cannot reach ${this.apiUrl} (${reason}). Is the ws-server container running?`);
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      let detail = res.statusText;
      try {
        detail = (await res.json()).error ?? detail;
      } catch {
        // body was not JSON
      }
      throw new DataSourceError(`API error ${res.status}: ${detail}`);
    }
    return as === 'json' ? res.json() : res.text();
  }

  private metricsCache?: Promise<MetricInfo[]>;

  /** Metric list for the query editor (cached per data source instance). */
  getMetrics(): Promise<MetricInfo[]> {
    if (!this.metricsCache) {
      this.metricsCache = (this.request('/api/metrics', 'json') as Promise<MetricInfo[]>).catch((e) => {
        this.metricsCache = undefined;
        throw e;
      });
    }
    return this.metricsCache;
  }

  async metricInfo(name: string): Promise<MetricInfo | undefined> {
    try {
      return (await this.getMetrics()).find((m) => m.name === name);
    } catch {
      return undefined;
    }
  }

  /** Lets the "metric" field use dashboard variables: query `metrics()` lists them. */
  async metricFindQuery() {
    const metrics = await this.getMetrics();
    return metrics.map((m) => ({ text: m.name, value: m.name }));
  }

  /** "Save & test": checks both the REST API and the WebSocket endpoint. */
  async testDatasource(): Promise<TestDataSourceResponse> {
    try {
      const health = (await this.request('/api/health', 'json')) as { status?: string };
      if (health.status !== 'ok') {
        return { status: 'error', message: `REST API answered but reported status "${health.status}"` };
      }
    } catch (e) {
      return { status: 'error', message: e instanceof Error ? e.message : String(e) };
    }
    const wsOk = await new Promise<boolean>((resolve) => {
      let socket: WebSocket;
      try {
        socket = new WebSocket(this.wsUrl);
      } catch {
        resolve(false);
        return;
      }
      const timer = setTimeout(() => {
        socket.close();
        resolve(false);
      }, this.timeoutMs);
      socket.onopen = () => {
        clearTimeout(timer);
        socket.close();
        resolve(true);
      };
      socket.onerror = () => {
        clearTimeout(timer);
        resolve(false);
      };
    });
    if (!wsOk) {
      return { status: 'error', message: `REST API OK, but the WebSocket ${this.wsUrl} did not accept a connection` };
    }
    const metrics = await this.getMetrics();
    return {
      status: 'success',
      message: `Connected: REST API and WebSocket are up. Metrics: ${metrics.map((m) => m.name).join(', ')}`,
    };
  }
}
