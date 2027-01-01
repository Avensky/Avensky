import shore from "./strandShore.json" with {type:"json"};

// TIGER/Line area-water rings in the same metre frame as the two SR 75
// carriageways. Even-odd fill preserves islands inside the bay polygons.
export const strandWaterRings = shore.rings;
const [west, north, east, south] = shore.bounds;
export const strandShoreBounds = {west,north,east,south};
const tileSize = 128;
const reach = 96;
const columns = Math.ceil((east - west) / tileSize);
const rows = Math.ceil((south - north) / tileSize);

type Edge = {x:number; z:number; dx:number; dz:number; length2:number};
type Tile = {near:Edge[]; wet?:boolean};
const rowAt = (z:number) => Math.max(0, Math.min(rows - 1, Math.floor((z - north) / tileSize)));

function indexShore() {
  const lines = Array.from({length:rows}, ():Edge[] => []);
  const tiles = Array.from({length:rows * columns}, ():Tile => ({near:[]}));
  for (const ring of strandWaterRings) {
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring[i];
      const [u, v] = ring[(i + 1) % ring.length];
      const dx = u - x, dz = v - z;
      const length2 = dx * dx + dz * dz;
      if (!length2) continue;
      const edge = {x, z, dx, dz, length2};
      const minZ = Math.min(z, v), maxZ = Math.max(z, v);
      if (dz) for (let j = rowAt(minZ); j <= rowAt(maxZ); j++) lines[j].push(edge);
      // A clipped survey edge participates in polygon filling. It does
      // not create a beach across open water at the edge of the crop.
      if ((!dx && (x === west || x === east)) || (!dz && (z === north || z === south))) continue;
      const left = Math.max(0, Math.floor((Math.min(x, u) - reach - west) / tileSize));
      const right = Math.min(columns - 1, Math.floor((Math.max(x, u) + reach - west) / tileSize));
      for (let j = rowAt(minZ - reach); j <= rowAt(maxZ + reach); j++) {
        for (let k = left; k <= right; k++) tiles[j * columns + k].near.push(edge);
      }
    }
  }
  return {lines, tiles};
}

let index:ReturnType<typeof indexShore> | undefined;

/** Signed metres to the mapped shore, positive in water, capped at ±96 m. */
export function strandShoreDistance(x:number, z:number):number|null {
  if (!Number.isFinite(x) || !Number.isFinite(z) || x < west || x >= east || z < north || z >= south) return null;
  index ??= indexShore();
  const row = Math.floor((z - north) / tileSize);
  const tile = index.tiles[row * columns + Math.floor((x - west) / tileSize)];
  if (tile.wet !== undefined) return tile.wet ? reach : -reach;
  let wet = false;
  for (const e of index.lines[row]) {
    if ((e.z > z) !== (e.z + e.dz > z) && x < e.x + e.dx * (z - e.z) / e.dz) wet = !wet;
  }
  if (!tile.near.length) tile.wet = wet;
  let nearest2 = reach * reach;
  for (const e of tile.near) {
    const u = x - e.x, v = z - e.z;
    const t = Math.min(1, Math.max(0, (u * e.dx + v * e.dz) / e.length2));
    const dx = u - t * e.dx, dz = v - t * e.dz;
    nearest2 = Math.min(nearest2, dx * dx + dz * dz);
  }
  return (wet ? 1 : -1) * Math.sqrt(nearest2);
}
