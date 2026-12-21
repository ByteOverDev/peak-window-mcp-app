# PeakWindow MCP App

An MCP App that analyzes upcoming weather at alpine peaks and trailheads worldwide, ranking the best windows for climbing and ascent. Uses the best available forecast model for each region: GeoSphere Austria C-LAEF AlpeAdria (1 km) for Austria and the Eastern Alps, MeteoSwiss ICON-CH2 (2 km) for the Alpine region, Météo-France AROME (2.5 km) for France, and Open-Meteo globally (~11 km).

<p align="center">
  <a href="https://byteoverdev.github.io/peak-window-mcp-app/">
    <img src="screenshot.png" alt="PeakWindow UI" width="700" />
  </a>
</p>

## What it does

- Fetches hourly forecasts (temperature, precipitation, wind, gusts, cloud cover, snow line) from the best available provider for the requested coordinates
- Automatically selects the highest-resolution model: GeoSphere (1 km, Eastern Alps), MeteoSwiss (2 km, Alpine region), Météo-France (2.5 km, France), or Open-Meteo (~11 km, global)
- Falls through to the next provider on API failure for resilience
- Lapse-corrects temperatures to summit elevation using model terrain derived from surface pressure (-6.5 °C/km)
- Scores each hour against alpine climbing thresholds and identifies contiguous good-weather windows
- Serves an interactive UI (React, uPlot charts) as an MCP App resource with horizon tape, mountain profile, and Ventusky-style chart panels

## Requirements

This is an **MCP App** — it requires an MCP host that supports the [Apps protocol](https://apps.extensions.modelcontextprotocol.io/) to render its interactive UI. Compatible hosts include:

- [Claude Desktop](https://claude.ai/download) (macOS / Windows)
- [ChatGPT](https://chatgpt.com/) (via OpenAI Apps SDK)
- Any chat client implementing the MCP Apps spec

The server runs as a standard MCP server over **stdio** or **SSE**. The rich UI (charts, horizon tape, mountain profile) renders inline in any compliant host. Without one you still get the scored text output.

[Live UI demo](https://byteoverdev.github.io/peak-window-mcp-app/) — fetches real forecasts in the browser; pick any peak to see its scored windows and real DEM silhouette.

## Setup

### Claude Desktop

Add to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "peak-window": {
      "command": "npx",
      "args": ["-y", "peak-window", "--stdio"]
    }
  }
}
```

Then ask Claude something like: *"What's the best weather window to climb Großglockner this week?"*

### HTTP server

```bash
npx peak-window        # starts on http://localhost:3001/mcp
```

### Development

```bash
git clone https://github.com/ByteOverDev/peak-window-mcp-app.git
cd peak-window-mcp-app
npm install
npm run dev            # hot reload (UI + server)
npm run serve:stdio    # stdio transport
```

## MCP tool

**`peak-window`** — provide `lat`, `lon`, and optionally `peakName` and `summitElevationM`. Returns scored hours, top weather windows, and a full time-series payload rendered by the embedded UI.

## Data sources

| Provider | Resolution | Coverage | Via |
|---|---|---|---|
| [GeoSphere Austria](https://data.hub.geosphere.at/) | 1 km | Eastern Alps (9.5–22.57°E, 43–51.5°N) | Direct API |
| [MeteoSwiss ICON-CH2](https://open-meteo.com/en/docs/meteoswiss-api) | 2 km | Alpine region (0.5–16.5°E, 43–49.9°N) | Open-Meteo |
| [Météo-France AROME](https://open-meteo.com/en/docs/meteofrance-api) | 2.5 km | France & surrounds (-9–14°E, 38–55°N) | Open-Meteo |
| [Open-Meteo](https://open-meteo.com/) | ~11 km | Global | Direct API |

### GeoSphere model terrain

The bundled 1 km terrain tiles are derived from [GeoSphere Austria’s official model orography](https://public.hub.geosphere.at/public/resources/misc/nwp_oro-v2-1km.nc) ([C-LAEF AlpeAdria dataset](https://data.hub.geosphere.at/en/dataset/nwp-v2-1h-1km), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). The data is cropped to the provider’s coverage and rounded to the nearest metre. Regenerate with `scripts/generate-geosphere-orography.py` when the model grid changes; no external terrain lookup is needed at runtime.
