# Public Space Observation Log

Lightweight web app for recording how people use a public space on a map. Select a survey boundary, start a logging session, place points, and export observations as CSV.

## Run locally

Because the app loads GeoJSON via `fetch`, you should serve it over a local web server (not `file://`).

Pick one of the options below from the project root:

### Option 1: Python
```powershell
python -m http.server 8000
```
Open `http://localhost:8000` in your browser.

### Option 2: Node.js (npx)
```powershell
npx http-server -p 8000
```
Open `http://localhost:8000` in your browser.

## Add boundaries

1. Put GeoJSON files in `geojson/`
2. After deploying, the app will automatically list all GeoJSON files in that folder as options for survey boundaries.
3. click scan folder button to update the list mannually.
