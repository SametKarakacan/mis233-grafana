# Superset chart plugin: "Samet Kaan Karakaçan"

Superset track of the MIS 233 final project, by **Samet Kaan Karakaçan (2022502147)**.

This folder holds the source of `superset-plugin-chart-hello-world`. It was generated with
`yo @superset-ui/superset` as a *Regular chart*, with the plugin name **Samet Kaan Karakaçan**, so the
chart type appears under my name in Superset. The template only dumped the query result as JSON.
I replaced it with a horizontal bar chart (`src/SupersetPluginChartHelloWorld.tsx`):

- The first numeric column is the value; the other columns form the label.
- The credit line *"Developed by Samet Kaan Karakaçan"* is always shown.
- The header, bold text and font size come from the generated *Customize* controls.
- Class names start with `sk-`. Superset's global Bootstrap CSS already styles `.row` and `.label`, and with those names the layout broke.

## How it was installed (Superset 4.1, Docker)

These are the course steps. The four fixes I needed for Superset 4.1 in December 2026 are marked **fix**.

```bash
git clone https://github.com/apache/superset.git -b 4.1 --depth 1 && cd superset
# docker-compose.yml: ":rw" on all superset volumes + "./root:/root:rw"  (course step)
# fix 1, Dockerfile: node:18-bullseye-slim -> node:18-bookworm-slim (Debian 11 security repo is gone)
# fix 2, Dockerfile: skip the in-image frontend build ("npm ci" fails on the 4.1 lock file;
#        the superset-node container builds the frontend anyway)
# fix 3, Dockerfile: skip playwright/firefox (only used for report screenshots)
# fix 4, docker/requirements-local.txt: "setuptools<76" (newer setuptools removed pkg_resources)
docker compose up db redis superset superset-init superset-node   # without websocket/nginx/workers (low resources; port 8080 is used by my ws-server)

docker exec -it superset_node bash
npm i -g yo
cd /app/superset-frontend/packages/generator-superset && npm i && npm link
mkdir -p /app/superset-frontend/packages/superset-plugin-chart-hello-world
cd /app/superset-frontend/packages/superset-plugin-chart-hello-world
chmod -R 777 . /root/ /app/superset-frontend/node_modules/
yo @superset-ui/superset          # name: Samet Kaan Karakaçan, Regular chart
cd /app/superset-frontend && npm i && npm i -S /app/superset-frontend/packages/superset-plugin-chart-hello-world
# MainPreset.js:
#   import { SupersetPluginChartHelloWorld } from 'superset-plugin-chart-hello-world';
#   new SupersetPluginChartHelloWorld().configure({ key: 'ext-hello-world' }),
cd packages/superset-plugin-chart-hello-world && npm run build-esm
```

`npm run build` also runs `tsc --build`. Inside the dev container it reports missing types for `@superset-ui/core`, because the workspace type declarations are not built in development mode. The JavaScript output (`esm/`) that webpack uses is not affected.

## Result

The chart type **Samet Kaan Karakaçan** on the `birth_names` example dataset: columns `state`, metric `SUM(num)`, row limit 10.

![Superset chart](superset-screenshot.png)
