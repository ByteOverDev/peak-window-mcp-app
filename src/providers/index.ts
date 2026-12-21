import type { ForecastProviderResult } from "./types.ts";
import { geosphereProvider } from "./geosphere.ts";
import { meteoFranceProvider, meteoSwissProvider, openMeteoProvider } from "./openmeteo.ts";

// Ordered by preference: direct APIs first, then high-res wrappers, global fallback last.
// GeoSphere wins in Central Europe (direct API, full native params).
// MeteoSwiss (2km) and Météo-France (2.5km) fill gaps via Open-Meteo wrappers.
const providers = [geosphereProvider, meteoSwissProvider, meteoFranceProvider, openMeteoProvider];

// Only score current/future, complete, contiguous hourly data. Null temperature,
// precipitation, snowfall or wind would otherwise be scored as benign weather.
// A successful HTTP response is not evidence that a forecast is usable.
function usableForecast(forecast: ForecastProviderResult, now: number): ForecastProviderResult {
  const hourMs = 60 * 60 * 1000;
  const currentHour = Math.floor(now / hourMs) * hourMs;
  if (forecast.hours.some(h => !Number.isFinite(Date.parse(h.time)))) {
    throw new Error("Forecast contains an invalid timestamp");
  }
  const hours = forecast.hours.filter(h => Date.parse(h.time) >= currentHour);
  if (hours.length < 4 || Date.parse(hours[0].time) > currentHour + hourMs) {
    throw new Error("Forecast is empty, stale or has insufficient upcoming hours");
  }
  for (let i = 0; i < hours.length; i++) {
    const h = hours[i];
    const time = Date.parse(h.time);
    if (time % hourMs !== 0 || (i > 0 && time - Date.parse(hours[i - 1].time) !== hourMs)) {
      throw new Error("Forecast hours are not contiguous");
    }
    if (![h.t2m, h.rr, h.snow, h.gust ?? h.wsp].every(v => typeof v === "number" && Number.isFinite(v))) {
      throw new Error("Forecast is missing essential weather data");
    }
  }
  return { ...forecast, hours };
}

export async function fetchForecast(lat: number, lon: number): Promise<ForecastProviderResult> {
  for (const provider of providers) {
    if (!provider.covers(lat, lon)) continue;
    try {
      const forecast = await provider.fetchForecast(lat, lon);
      return usableForecast(forecast, Date.now());
    } catch (err) {
      if (provider !== providers.at(-1)) {
        console.error(`${provider.name} failed, falling back:`, err);
        continue;
      }
      throw err;
    }
  }
  throw new Error(`No forecast provider covers (${lat}, ${lon})`);
}

export type { ForecastProviderResult };
