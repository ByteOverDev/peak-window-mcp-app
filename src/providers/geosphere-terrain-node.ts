import { readFile } from "node:fs/promises";

export type TerrainTile = "south" | "north";

// Source execution via tsx uses Node's filesystem, without a bundler asset loader.
export async function loadTerrainTile(tile: TerrainTile): Promise<Uint8Array<ArrayBuffer>> {
  const url = tile === "south"
    ? new URL("./geosphere-orography-south.gz", import.meta.url)
    : new URL("./geosphere-orography-north.gz", import.meta.url);
  return Uint8Array.from(await readFile(url));
}
