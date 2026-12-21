import south from "./geosphere-orography-south.gz?inline";
import north from "./geosphere-orography-north.gz?inline";

export type TerrainTile = "south" | "north";

// Vite's browser build and esbuild's distributed server inline both compressed
// tiles, so neither the standalone page nor the npm package needs extra files.
export async function loadTerrainTile(tile: TerrainTile): Promise<Uint8Array<ArrayBuffer>> {
  const dataUrl = tile === "south" ? south : north;
  const encoded = dataUrl.slice(dataUrl.indexOf(",") + 1);
  return Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
}
