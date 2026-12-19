# MIS 233 Final Project: Grafana Plugins

**Samet Kaan Karakaçan** · 2022502147 · MIS 233, Boğaziçi University, Fall 2026 · GitHub: [SametKarakacan](https://github.com/SametKarakacan)

This project contains four Grafana plugins (three panels and one data source) and a small server that feeds them data:

| Folder | What it is |
|---|---|
| [`panel/`](panel) | **Panel plugin** `sametkarakacan-name-panel`. A time-series chart with line, area and bar modes, a threshold, hover tooltips, pinned points, a legend, statistics, and **in-browser AI forecasting and anomaly detection**. It shows *"Developed by Samet Kaan Karakaçan"* on every panel. |
| [`insight-panel/`](insight-panel) | **Additional panel plugin** `sametkarakacan-insight-panel`. One KPI card per series with the last value, its change against the mean, the AI forecast ± interval, the anomaly count and the model-vs-baseline quality, plus a sparkline. It uses the same in-browser forecaster as the main panel. |
| [`gauge-panel/`](gauge-panel) | **Additional panel plugin** `sametkarakacan-gauge-panel`. Arc gauges with warning and critical bands; the value is reduced with last / mean / max / min, and there is a sparkline under each gauge. |
| [`datasource/`](datasource) | **Data source plugin** `sametkarakacan-live-datasource`. It reads REST JSON, CSV and **WebSocket live streams**, and can also generate mock data. It has query parameters, transforms (moving average, rate), table or time-series output, error handling and a connection test. |
| [`superset-plugin/`](superset-plugin) | **Superset chart plugin** (Superset track). It was generated with the course's `yo @superset-ui/superset` steps, and the chart type is named **Samet Kaan Karakaçan**. It draws a horizontal bar chart of the query result under my name. The folder also explains the four fixes Superset 4.1 needed to build in 2026. |
| [`ws-server/`](ws-server) | A demo metrics server (Node.js + `ws`). It serves REST history (`/api/series`, JSON or CSV) and pushes live points over WebSocket (`/live`). |
| [`provisioning/`](provisioning) | Pre-configured data sources and the demo dashboard `MIS 233 — Samet Kaan Karakaçan` (dashboard JSON: [`provisioning/dashboards/mis233.json`](provisioning/dashboards/mis233.json)). |

```mermaid
flowchart LR
  subgraph Browser
    P[Panel plugin<br/>chart + AI ensemble]
    D[Data source plugin]
  end
  S[(ws-server<br/>:8080)]
  T[(Grafana TestData)]
  D -- "REST JSON / CSV" --> S
  D -- "WebSocket /live" --> S
  D --> P
  T --> P
```

---

## Run it

Requirements: **Docker** (Docker Desktop on Windows/macOS) and **Node.js 22+** (on Windows, use Node inside WSL 2 Ubuntu).

```bash
# 1) build the four plugins
for p in panel datasource insight-panel gauge-panel; do (cd $p && npm install && npm run build); done

# 2) start Grafana + the metrics server
docker compose up
```

Open **http://localhost:3000**. The home dashboard is *MIS 233 — Samet Kaan Karakaçan*, and no login is needed in this local setup.
The API is at http://localhost:8080/api/health.

To change the code while Grafana is running, use `npm run dev` inside `panel/` or `datasource/`, which rebuilds on save, and then refresh the browser.

### Tests

```bash
cd panel      && npm run typecheck && npm run lint && npm run test:ci   # 21 tests
cd datasource && npm run typecheck && npm run lint && npm run test:ci   # 17 tests
cd insight-panel && npm run test:ci                                     # 2 tests
cd gauge-panel   && npm run test:ci                                     # 6 tests
cd ws-server  && npm install && npm test                                # 6 tests
```

The same checks run on GitHub Actions on every push ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

---

## The demo dashboard

| Panel | Data | Shows |
|---|---|---|
| CPU: REST history + AI forecast | our data source, REST JSON | forecast with a 95 % band, anomalies circled (the 7-minute CPU spikes) |
| Live CPU: WebSocket stream | our data source, live mode | a point every second; the AI retrains on the stream every few seconds |
| Requests/s: CSV + moving average + threshold | our data source, CSV mode, 2 queries | area mode, threshold highlight, AI flags the outages |
| TestData random walk | Grafana's built-in TestData | our panel in bar mode with an existing data source |
| Temperature | our data source | our data source in Grafana's **core** time-series panel |
| AI Insight | our data source, 3 metrics | second panel plugin: AI KPI cards |
| Threshold Gauge | our data source, 2 metrics | third panel plugin: gauges with threshold bands |

## Panel plugin features

- **Real data from Grafana queries.** Every numeric field of every frame with a time field becomes a series, using Grafana's display names and units.
- **Options:** draw mode (line / area / bars), series color, line width, points, legend, statistics, footer note, threshold value and color, and AI settings.
- **Interactivity:**
  - Hover shows a crosshair and a tooltip with all series, plus the AI forecast value ± its interval.
  - Click pins a point with its value; *Clear pins* removes all pins.
  - Clicking a legend item hides or shows that series.
- **Responsive layout:** panels narrower than 420 px or shorter than 200 px switch to a compact layout, and axis labels adapt to the time span.
- The developer credit is always visible, also when there is no data.

## Data source plugin features

- **Modes:** REST (JSON), CSV (download and parse), Live (WebSocket streaming into a `CircularDataFrame`), and Mock (works offline).
- **Query editor:**
  - metric (loaded from `/api/metrics`, custom values and `$variables` allowed)
  - transform (none / moving average / rate per second) and window size
  - points (REST) or interval and buffer (live)
  - format (time series / table) and alias
- **Conversion:** API data becomes Grafana data frames with time and value fields and units. Transforms behave the same in history and live mode.
- **Errors:**
  - unreachable server, with a timeout
  - HTTP errors, showing the server's own message (for example *Unknown metric "x"*)
  - malformed responses
  - WebSocket connection failure, and a closed live connection
- **Save & test** checks both the REST API and the WebSocket endpoint.

---

## AI section: a deep ensemble trained in the browser

**Idea.** A monitoring panel should not only show what happened. It should also show what will probably happen next, how sure it is, and which points did not fit the pattern. All of this runs **client-side, inside the panel's JavaScript, on exactly the data Grafana gives the panel**. There is no external API and no data leaves the browser. It works with any data source, including the live WebSocket stream.

**Method** ([`panel/src/ai/forecaster.ts`](panel/src/ai/forecaster.ts), about 300 lines, no ML library):

1. **Pre-processing:** gaps are filled by linear interpolation, then values are z-score normalised.
2. **Model:** an *ensemble of 5 small neural networks*. Each one is a 1-hidden-layer MLP with 12 tanh units, trained with Adam and L2 regularisation. It is written from scratch in TypeScript with a seeded PRNG, so results are reproducible.
3. **Inputs:**
   - The last *L* values, re-centred on the most recent value. The network therefore predicts the **change**, which makes "no change" (the naive forecast) its starting point.
   - The current level, so the network can learn **mean reversion**. Without this input, long recursive forecasts drifted away; this was found during development.
4. **Uncertainty:**
   - *epistemic* uncertainty comes from the disagreement between the 5 networks (deep-ensemble idea)
   - *aleatoric* uncertainty comes from the in-sample residual spread, growing with the forecast step
   - together they give the **95 % band**
5. **Anomaly detection:**
   - the one-step-ahead residual of every point is scored with a **robust z-score (median / MAD)**, so the anomalies do not hide themselves by inflating the scale
   - a floor tied to the residual standard deviation prevents false alarms on sensors that repeat values; this was found on the live stream during testing
   - the threshold is a panel option
6. **Honest evaluation:**
   - before the final fit, the ensemble is trained on the first 80 % and scored on the last 20 %
   - the panel prints the result against the **naive baseline** (*next = last*), for example *"beats naive baseline by 24 %"*
   - if the model is not better, the panel says so
7. **Performance:** training takes about 100–200 ms for 300 points. On live data, retraining is throttled to once every 4 s and runs outside the render path, so the panel stays responsive.

**Observed results** on the demo data (dashboard defaults, 300 points):

| Series | Model vs naive (one-step MAE, held-out 20 %) | Anomalies found |
|---|---|---|
| CPU (REST) | about 24–29 % better | all injected 7-minute spikes |
| CPU (live, 250 ms) | about 10 % better | none (the stream had no spike in the window) |
| Requests/s (CSV) | about 7 % better | the start and end of each outage |

These numbers come from the generated demo data and will vary slightly with the time window. The tests check the main claims on synthetic data:
- the model beats the naive baseline on a noisy sine
- an injected spike is flagged
- the forecast does not drift away
- results are deterministic for a fixed seed

---

## Bonus points claimed

| Category | Claim | Where |
|---|---|---|
| Datasource usage | 1 | TestData panel (existing data source) |
| Datasource ops | 5 | REST and CSV parsing, moving average / rate, time series or table, query parameters, variables, error handling |
| Datasource add | 5 | `datasource/`, a new data source plugin |
| Panel ops | up to 15 | real query data, 3 draw modes, 12 options, tooltip, pinning, legend toggle, threshold, stats, responsive layout |
| Additional panel | 2 | two extra panel plugins: `insight-panel` (AI KPI cards) and `gauge-panel` (threshold gauges) |
| AI | up to 10 | in-browser deep-ensemble forecast, uncertainty band, robust anomaly detection, baseline evaluation |
| WebSocket | 5 | `ws-server` `/live` and live mode of the data source |
| Test | 1 | 52 automated tests (Jest and node:test) plus CI |
| GitHub | 1 | this repository |
| Documentation | 1 | this README |
| Good code | 1–3 | TypeScript, lint-clean, modules separated (lib / ai / components), CI |
| Superset | 5 | `superset-plugin/`: chart type "Samet Kaan Karakaçan" running in Superset 4.1 |
| YouTube | 1 | demo video link below |

**Demo video:** https://youtu.be/mBU72VcjOnU

---

## Project layout

```
panel/src/
  components/SimplePanel.tsx   chart, interaction, layout
  lib/series.ts, lib/scale.ts  data extraction, statistics, scales, SVG paths
  ai/forecaster.ts             neural-network ensemble, forecast, anomalies
  ai/useForecast.ts            throttled React hook
  ai/insight.ts                one-line plain-language summary
datasource/src/
  datasource.ts                REST / CSV / WebSocket / mock, test connection
  transform.ts                 parsing, transforms, data frames
  components/                  query and config editors
insight-panel/src/             AI KPI cards (reuses the forecaster)
gauge-panel/src/               threshold gauges
ws-server/
  server.js, signals.js        REST + WebSocket server, deterministic demo signals
```

Built with [`@grafana/create-plugin`](https://grafana.com/developers/plugin-tools) for Grafana 13.2.

## Note on tools

I used an AI assistant (Claude) while building and documenting this project; I reviewed, ran and tested everything myself.
