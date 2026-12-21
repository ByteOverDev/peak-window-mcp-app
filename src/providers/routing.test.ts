import { afterEach, describe, expect, it, vi } from "vitest";
import { geosphereProvider } from "./geosphere.ts";
import { meteoSwissProvider, meteoFranceProvider, openMeteoProvider } from "./openmeteo.ts";
import { fetchForecast } from "./index.ts";
import type { ForecastProviderResult } from "./types.ts";

// Representative peaks: [name, lat, lon]
const MATTERHORN = [45.9763, 7.6586] as const;   // Swiss/Italian — 7.66°E
const MONT_BLANC = [45.8326, 6.8652] as const;   // French — 6.87°E
const GROSSGLOCKNER = [47.0747, 12.6939] as const; // Austrian — 12.69°E
const WILDSPITZE = [46.8853, 10.8678] as const;  // Austrian (Ötztal) — 10.87°E

describe("provider routing — GeoSphere is Austria-centric", () => {
  it("does NOT claim Swiss/French western-Alps peaks", () => {
    expect(geosphereProvider.covers(...MATTERHORN)).toBe(false);
    expect(geosphereProvider.covers(...MONT_BLANC)).toBe(false);
  });

  it("still claims Austrian / Eastern-Alps peaks", () => {
    expect(geosphereProvider.covers(...GROSSGLOCKNER)).toBe(true);
    expect(geosphereProvider.covers(...WILDSPITZE)).toBe(true);
  });

  it("hands western-Alps peaks to MeteoSwiss (next in router order)", () => {
    // MeteoSwiss has priority over GeoSphere here only because GeoSphere now abstains.
    expect(meteoSwissProvider.covers(...MATTERHORN)).toBe(true);
    expect(meteoFranceProvider.covers(...MONT_BLANC)).toBe(true);
  });
});


const NOW = new Date("2026-12-21T16:30:00Z");
const result = (providerId: string): ForecastProviderResult => ({
  gridLat: GROSSGLOCKNER[0], gridLon: GROSSGLOCKNER[1], gridElevationM: 3113,
  gridResolutionKm: 1, providerId, source: providerId,
  hours: Array.from({ length: 5 }, (_, i) => ({
    time: new Date(Date.UTC(2026, 11, 21, 16 + i)).toISOString(),
    t2m: -5, rr: 0, snow: 0, wsp: 0, gust: 0, tcc: 0, dd: 0,
    snowlmt: null, feelsLike: null, freezingLevel: null, precipType: "none",
  })),
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("forecast validity and fallback", () => {
  function mockProviders(first: ForecastProviderResult) {
    vi.useFakeTimers(); vi.setSystemTime(NOW);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(geosphereProvider, "fetchForecast").mockResolvedValue(first);
    return vi.spyOn(meteoSwissProvider, "fetchForecast").mockResolvedValue(result("meteoswiss"));
  }
  it("falls back after an HTTP-success empty forecast", async () => {
    const fallback = mockProviders({ ...result("geosphere"), hours: [] });
    expect((await fetchForecast(...GROSSGLOCKNER)).providerId).toBe("meteoswiss");
    expect(fallback).toHaveBeenCalledOnce();
  });
  it("does not present archived timestamps as a live forecast", async () => {
    const stale = result("geosphere");
    stale.hours.forEach(h => { h.time = h.time.replace("12-21", "11-06"); });
    mockProviders(stale);
    expect((await fetchForecast(...GROSSGLOCKNER)).providerId).toBe("meteoswiss");
  });
  it("rejects missing weather and gaps, rather than treating them as ideal", async () => {
    const incomplete = result("geosphere"); incomplete.hours[2].rr = null;
    mockProviders(incomplete);
    expect((await fetchForecast(...GROSSGLOCKNER)).providerId).toBe("meteoswiss");
    const gap = result("geosphere"); gap.hours.splice(2, 1);
    vi.mocked(geosphereProvider.fetchForecast).mockResolvedValue(gap);
    expect((await fetchForecast(...GROSSGLOCKNER)).providerId).toBe("meteoswiss");
  });
  it("drops past hours while preserving zeros and region preference", async () => {
    const valid = result("geosphere");
    valid.hours.unshift({ ...valid.hours[0], time: "2026-12-21T15:00:00Z" });
    const fallback = mockProviders(valid);
    const actual = await fetchForecast(...GROSSGLOCKNER);
    expect(actual.providerId).toBe("geosphere");
    expect(actual.hours).toHaveLength(5);
    expect(actual.hours[0].rr).toBe(0);
    expect(fallback).not.toHaveBeenCalled();
  });
  it("validates freshness at response time when a fetch crosses an hour boundary", async () => {
    const hours = result("geosphere");
    const fallback = mockProviders(hours);
    vi.setSystemTime(new Date("2026-12-21T15:59:59Z"));
    hours.hours = hours.hours.map((h, i) => ({
      ...h, time: new Date(Date.UTC(2026, 11, 21, 17 + i)).toISOString(),
    }));
    vi.mocked(geosphereProvider.fetchForecast).mockImplementation(async () => {
      vi.setSystemTime(new Date("2026-12-21T16:00:01Z"));
      return hours;
    });
    const actual = await fetchForecast(...GROSSGLOCKNER);
    expect(actual.providerId).toBe("geosphere");
    expect(actual.hours[0].time).toBe("2026-12-21T17:00:00.000Z");
    expect(fallback).not.toHaveBeenCalled();
  });
  it("fails explicitly when every provider has unusable data", async () => {
    const empty = { ...result("geosphere"), hours: [] };
    vi.useFakeTimers(); vi.setSystemTime(NOW);
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const p of [geosphereProvider, meteoSwissProvider, meteoFranceProvider, openMeteoProvider]) {
      vi.spyOn(p, "fetchForecast").mockResolvedValue(empty);
    }
    await expect(fetchForecast(...GROSSGLOCKNER)).rejects.toThrow("Forecast is empty");
  });
});
