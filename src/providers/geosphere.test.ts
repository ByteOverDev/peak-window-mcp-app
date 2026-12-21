import { execFileSync } from "node:child_process";
import { afterEach, describe, expect, it, vi } from "vitest";
import { geosphereProvider } from "./geosphere.ts";
import { gridElevation } from "./geosphere-orography.ts";

const point = [47.079, 12.6997] as const;
const data = (values: (number | null)[]) => ({ data: values });

afterEach(() => vi.unstubAllGlobals());

describe("GeoSphere 1km adapter", () => {
  it("maps the v2 fields without differencing hourly precipitation", async () => {
    const forecast = {
      timestamps: ["2026-12-21T16:00+00:00", "2026-12-21T17:00+00:00"],
      features: [{ geometry: { coordinates: [point[1], point[0]] }, properties: { parameters: {
        "2t": data([-10, -11]), tp: data([0.6, 0.3]), sf: data([0.5, 0.2]),
        "10u": data([3, 0]), "10v": data([4, 0]), "10fg": data([12, 0]),
        tcc: data([75, 0]), snowlmt: data([1100, null]),
      } } }],
    };
    const mock = vi.fn(async (_url: URL) => Response.json(forecast));
    vi.stubGlobal("fetch", mock);
    const actual = await geosphereProvider.fetchForecast(47.0747, 12.6939);
    const url = new URL(String(mock.mock.calls[0]?.[0]));
    expect(url.pathname).toContain("nwp-v2-1h-1km");
    expect(url.searchParams.get("parameters")).toBe("2t,tcc,tp,sf,snowlmt,10u,10v,10fg");
    expect(actual.gridResolutionKm).toBe(1);
    expect(actual.gridElevationM).toBe(3113); // rounded official model cell, not actual summit 3798m
    expect(actual.hours[0]).toMatchObject({ t2m: -10, wsp: 5, gust: 12, rr: 0.6, snow: 0.5, tcc: 0.75, snowlmt: 1100 });
    expect(actual.hours[1]).toMatchObject({ t2m: -11, wsp: 0, gust: 0, rr: 0.3, snow: 0.2, tcc: 0, snowlmt: null });
  });
  it("rejects an empty GeoJSON response", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ timestamps: [], features: [] })));
    await expect(geosphereProvider.fetchForecast(...point)).rejects.toThrow("empty forecast");
  });
  it("loads both terrain tiles from TypeScript source through tsx without bundler loaders", () => {
    const script = `import { gridElevation } from './src/providers/geosphere-orography.ts';
      const south = await gridElevation(47.079, 12.6997);
      const north = await gridElevation(47.25, 9.4867);
      console.log(JSON.stringify([south, north]));`;
    const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], {
      encoding: "utf8", timeout: 15000,
    });
    expect(JSON.parse(output)).toEqual([3113, 455]);
  });
  it("looks up the model grid only, refusing off-grid coordinates", async () => {
    expect(await gridElevation(...point)).toBe(3113);
    expect(await gridElevation(47.25, 9.4867)).toBe(455); // first row of the north tile
    expect(await gridElevation(51.498, 22.5682)).toBe(160); // NE corner
    await expect(gridElevation(47.0747, 12.6939)).rejects.toThrow("outside the known model grid");
  });
});
