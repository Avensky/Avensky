import { terrainPatch, validateTerrain, terrainIndices } from "./terrainGrid.ts";
import type { LayoutObject, V3 } from "./layoutDocument.ts";

const HEX = /^[0-9a-f]{64}$/;
const BASELINE = /^[0-9a-f]{40}$/;
export const TERRAIN_REVIEW_LIMIT = 512 * 1024;
export const TERRAIN_REVIEW_WORLD = "binational_practice";
type Header = {
  format: "avensky-terrain-review"; version: 1; mapId: typeof TERRAIN_REVIEW_WORLD;
  baseline: string; sourceRevision: string; sourcePayloadSHA256: string;
  origin: [number, number]; originEN: [number, number]; crs: "EPSG:6340";
  verticalDatum: "NAVD88"; horizontalScale: 1; verticalScale: 1; metresPerUnit: 1;
  west: number; north: number; spacing: 0.5; rows: 201; columns: 201; collarM: 5;
  classification: "measured-height-provisional-land"; gameZeroNavd88: null; releaseAllowed: false;
};
export type TerrainReview = {
  readonly metadata: Readonly<Header>;
  readonly hash: string;
  readonly elevationRange: readonly [number, number];
  readonly objects: readonly LayoutObject[];
};
function requireValid(ok: unknown, reason: string): asserts ok {
  if (!ok) throw Error(reason);
}
const record = (x: unknown): Record<string, unknown> => {
  requireValid(x && typeof x === "object" && !Array.isArray(x), "Invalid terrain review packet.");
  return x as Record<string, unknown>;
};
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const pair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every(finite);
const hexdigest = (b: ArrayBuffer) => Array.from(new Uint8Array(b), v => v.toString(16).padStart(2, "0")).join("");
function parseHeader(raw: string): Header {
  const d = record(JSON.parse(raw));
  requireValid(d.format === "avensky-terrain-review" && d.version === 1 && d.mapId === TERRAIN_REVIEW_WORLD, "Wrong terrain review format or world.");
  requireValid(typeof d.baseline === "string" && BASELINE.test(d.baseline) &&
    typeof d.sourceRevision === "string" && HEX.test(d.sourceRevision) &&
    typeof d.sourcePayloadSHA256 === "string" && HEX.test(d.sourcePayloadSHA256), "Missing source revision or payload identity.");
  requireValid(pair(d.origin) && d.origin[0] === -117.163 && d.origin[1] === 32.716 &&
    pair(d.originEN) && Math.abs(d.originEN[0] - 484724.6151178514) < 1e-7 &&
    Math.abs(d.originEN[1] - 3619815.1366035114) < 1e-7, "Unexpected source origin.");
  requireValid(d.crs === "EPSG:6340" && d.verticalDatum === "NAVD88" &&
    d.horizontalScale === 1 && d.verticalScale === 1 && d.metresPerUnit === 1, "Terrain review must be true 1:1 projected metres.");
  requireValid(finite(d.west) && finite(d.north) && (d.west - 486000.25) % .5 === 0 &&
    (3610749.75 - d.north) % .5 === 0 &&
    d.west >= 486005.25 && d.west + 100 <= 487994.75 && d.north <= 3610744.75 &&
    d.north - 100 >= 3609755.25 &&
    d.spacing === .5 && d.rows === 201 && d.columns === 201 && d.collarM === 5, "Invalid bounded 100-metre survey dimensions.");
  requireValid(d.classification === "measured-height-provisional-land" && d.gameZeroNavd88 === null &&
    d.releaseAllowed === false, "Only non-activated survey evidence is accepted; no gameplay datum is implied.");
  return d as Header;
}
/** Decodes a read-only private survey selected by the editor owner. A digest
 * detects corruption, not trust or authority. This path never registers solid
 * objects, edits the active world, changes map identity, or submits editor_apply. */
export async function readTerrainReview(source: string, currentMap: string): Promise<TerrainReview> {
  requireValid(currentMap === TERRAIN_REVIEW_WORLD, "Open the existing San Diego–Baja world first.");
  requireValid(new TextEncoder().encode(source).byteLength <= TERRAIN_REVIEW_LIMIT, "Terrain review file exceeds 512 KiB.");
  const obj = record(JSON.parse(source));
  requireValid(typeof obj.header === "string" && obj.header.length < 4096 &&
    typeof obj.heights === "string" && obj.heights.length <= 216000 &&
    typeof obj.sha256 === "string" && HEX.test(obj.sha256), "Invalid review envelope.");
  const meta = parseHeader(obj.header);
  const data = Uint8Array.from(atob(obj.heights), c => c.charCodeAt(0));
  requireValid(data.length === 201 * 201 * 4, "Incomplete review sample grid.");
  const prefix = new TextEncoder().encode(obj.header);
  const payload = new Uint8Array(prefix.length + 1 + data.length);
  payload.set(prefix); payload.set(data, prefix.length + 1);
  requireValid(hexdigest(await crypto.subtle.digest("SHA-256", payload)) === obj.sha256,
    "Terrain review digest mismatch.");
  const view = new DataView(data.buffer);
  const heights = Array.from({ length: 201 * 201 }, (_, index) => view.getFloat32(4 * index, true));
  const lo = Math.min(...heights), hi = Math.max(...heights);
  requireValid(heights.every(Number.isFinite) && lo >= -100 && hi <= 2000 &&
    hi - lo <= 100, "Invalid or unbounded elevation samples.");
  // Native-schema terrain grids, in local preview coordinates. Absolute source
  // projected coordinates and NAVD88 heights remain in metadata. Local review
  // is neither a corrected host frame nor an in-world position migration.
  const objects: LayoutObject[] = [];
  for (let r = 0; r < 200; r += 40) for (let c = 0; c < 200; c += 40) {
    const rows: V3[][] = Array.from({ length: 41 }, (_, dr) =>
      Array.from({ length: 41 }, (_, dc) => [
        (c + dc) * .5 - 50, heights[(r + dr) * 201 + c + dc] - lo, (r + dr) * .5 - 50]));
    const item = terrainPatch("terrain-review-" + r + "-" + c, "Measured terrain review", rows, "#b7a982");
    item.locked = true; item.solid = false;
    // Keep shared samples exact; do not use rounded normalized heights.
    item.terrain!.points = rows.flat().map(p => p.map((v, i) => (v - item.position[i]) / item.size[i]) as V3);
    requireValid(validateTerrain(item.terrain) === 3200, "Invalid review terrain grid.");
    objects.push(item);
  }
  return { metadata: meta, hash: obj.sha256, elevationRange: [lo, hi], objects };
}
export function terrainReviewMesh(review: TerrainReview) {
  const positions: number[] = [], indices: number[] = [];
  const bySourceCell = new Map<number, number>();
  for (const object of review.objects) {
    const grid = object.terrain!, vertexIds: number[] = [];
    for (const p of grid.points) {
      const [x,y,z] = p.map((v, i) => object.position[i] + v * object.size[i]);
      const column = Math.round((x+50)*2), row = Math.round((z+50)*2);
      requireValid(Math.abs(x+50-column/2)<1e-8 && Math.abs(z+50-row/2)<1e-8 &&
        row>=0 && row<=200 && column>=0 && column<=200, "Terrain mesh escaped its measured lattice.");
      const key=row*201+column;
      let vertex=bySourceCell.get(key);
      if(vertex===undefined){
        vertex=positions.length/3;positions.push(column/2-50,y,row/2-50);bySourceCell.set(key,vertex);
      }else requireValid(Math.abs(positions[vertex*3+1]-y)<1e-9,"Terrain review seam height mismatch.");
      vertexIds.push(vertex);
    }
    for (const index of terrainIndices(grid)) indices.push(vertexIds[index]);
  }
  requireValid(bySourceCell.size===201*201,"Incomplete terrain review mesh.");
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}
export function terrainReviewBlockers(frame: { horizontalScale?: number; verticalScale?: number }, review: TerrainReview) {
  const blockers: string[] = [];
  if (frame.horizontalScale !== 1 || frame.verticalScale !== 1)
    blockers.push("Installed world still uses compressed horizontal or vertical scale.");
  if (review.metadata.gameZeroNavd88 === null) blockers.push("NAVD88-to-game water datum is not registered.");
  // No client-provided file can attest server admission/rollback or collision.
  blockers.push("Independent native terrain admission, collision, streaming and owner review are required.");
  return blockers;
}
