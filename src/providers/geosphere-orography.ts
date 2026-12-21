import south from "./geosphere-orography-south.gz?inline";
import north from "./geosphere-orography-north.gz?inline";

// Model terrain from GeoSphere Austria's official NWP-v2 orography, not the
// real summit elevation or mean sea-level pressure. See scripts/generate-geosphere-orography.py.
const SOUTH = 43.002;
const WEST = 9.4867;
const LAT_STEP = 0.009;
const LON_STEP = 0.0135;
const ROWS = 945;
const COLS = 970;
const SPLIT = 472;
const cache = new Map<string, Promise<DataView>>();

function decode(url: string, rows: number): Promise<DataView> {
  const cached = cache.get(url);
  if (cached) return cached;
  const promise = (async () => {
    const encoded = url.slice(url.indexOf(",") + 1);
    const compressed = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"));
    const buffer = await new Response(stream).arrayBuffer();
    if (buffer.byteLength !== rows * COLS * 2) throw new Error("Invalid GeoSphere orography asset");
    return new DataView(buffer);
  })();
  cache.set(url, promise);
  return promise;
}

export async function gridElevation(lat: number, lon: number): Promise<number> {
  const row = Math.round((lat - SOUTH) / LAT_STEP);
  const col = Math.round((lon - WEST) / LON_STEP);
  // Use the effective grid coordinate from the API, not the requested peak.
  // Refuse to extrapolate if the API grid changes or returns an unexpected point.
  if (!Number.isFinite(row) || !Number.isFinite(col) || row < 0 || row >= ROWS || col < 0 || col >= COLS
    || Math.abs(lat - (SOUTH + row * LAT_STEP)) > 1e-5
    || Math.abs(lon - (WEST + col * LON_STEP)) > 1e-5) {
    throw new Error(`GeoSphere returned a point outside the known model grid (${lat}, ${lon})`);
  }
  const isSouth = row < SPLIT;
  const tile = await decode(isSouth ? south : north, isSouth ? SPLIT : ROWS - SPLIT);
  const tileRow = isSouth ? row : row - SPLIT;
  return tile.getInt16((tileRow * COLS + col) * 2, true);
}
