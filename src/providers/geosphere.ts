import type { HourData } from "../scoring.ts";
import { gridElevation } from "./geosphere-orography.ts";
import type { ForecastProvider, ForecastProviderResult } from "./types.ts";

const GEOSPHERE_BASE = "https://dataset.api.hub.geosphere.at/v1";
const FORECAST_RESOURCE = "nwp-v2-1h-1km";
const PARAMS = ["2t", "tcc", "tp", "sf", "snowlmt", "10u", "10v", "10fg"];

// C-LAEF AlpeAdria deterministic model grid, from the timeseries metadata.
const BBOX = { south: 43.002, west: 5.0317, north: 51.498, east: 22.5682 };
// Preserve region-aware routing: west of the Austria-centric core, the
// MeteoSwiss/Météo-France providers continue to take precedence.
const PREFERRED_WEST = 9.5;

interface GeoSphereForecast {
  timestamps: string[];
  features: Array<{
    geometry: { coordinates: [number, number] };
    properties: {
      parameters: Record<string, { data: (number | null)[] }>;
    };
  }>;
}

function magnitude(u: number | null, v: number | null): number | null {
  if (u == null || v == null) return null;
  return Math.hypot(u, v);
}

function windDirection(u: number | null, v: number | null): number | null {
  if (u == null || v == null) return null;
  return ((Math.atan2(-u, -v) * 180) / Math.PI + 360) % 360;
}

export const geosphereProvider: ForecastProvider = {
  name: "geosphere",

  covers(lat, lon) {
    return lat >= BBOX.south && lat <= BBOX.north && lon >= Math.max(BBOX.west, PREFERRED_WEST) && lon <= BBOX.east;
  },

  async fetchForecast(lat, lon): Promise<ForecastProviderResult> {
    const url = new URL(`${GEOSPHERE_BASE}/timeseries/forecast/${FORECAST_RESOURCE}`);
    url.searchParams.set("lat_lon", `${lat},${lon}`);
    url.searchParams.set("parameters", PARAMS.join(","));
    url.searchParams.set("output_format", "geojson");

    const res = await fetch(url);
    if (!res.ok) throw new Error(`GeoSphere API error ${res.status}: ${await res.text()}`);
    const json = (await res.json()) as GeoSphereForecast;
    const feat = json.features?.[0];
    if (!feat || !json.timestamps?.length) throw new Error("GeoSphere returned an empty forecast");
    const params = feat.properties.parameters;
    const at = (key: string, i: number): number | null => {
      const value = params[key]?.data[i];
      return typeof value === "number" && Number.isFinite(value) ? value : null;
    };

    // V2 reports precipitation and snowfall in kg/m² for the previous hour
    // (numerically mm of water), not totals accumulated from the model run.
    const hours: HourData[] = json.timestamps.map((time, i) => {
      const u = at("10u", i), v = at("10v", i), cloud = at("tcc", i);
      return {
        time,
        t2m: at("2t", i),
        rr: at("tp", i),
        wsp: magnitude(u, v),
        gust: at("10fg", i),
        tcc: cloud == null ? null : cloud / 100,
        snow: at("sf", i),
        snowlmt: at("snowlmt", i),
        dd: windDirection(u, v),
        feelsLike: null,
        freezingLevel: null,
        precipType: "none" as const,
      };
    });

    const [gridLon, gridLat] = feat.geometry.coordinates;
    return {
      hours,
      gridLat,
      gridLon,
      // V2 does not provide surface pressure or terrain height in the point
      // response. Use the published static orography for the exact grid point.
      gridElevationM: await gridElevation(gridLat, gridLon),
      gridResolutionKm: 1,
      providerId: "geosphere",
      source: "GeoSphere Austria — C-LAEF AlpeAdria 1km",
    };
  },
};
