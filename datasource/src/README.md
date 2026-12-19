# Samet Live Data (REST + WebSocket)

Data source plugin for the MIS 233 final project, **developed by Samet Kaan Karakaçan (2022502147)**.

- **REST (JSON)** and **CSV** history for the dashboard time range
- **Live** mode: WebSocket stream into Grafana streaming frames
- **Mock** mode: generated in the browser, no server needed
- Query parameters: metric, points / interval / buffer, transform (moving average, rate), format (time series / table), alias, dashboard variables
- Clear error messages and a connection test for both REST and WebSocket

Pair it with the `ws-server` from the repository (`docker compose up`).
