import { BufferGeometry, Float32BufferAttribute } from "three";
import plan from "../../../avenlab-server/src/world/streetGround.json" with { type: "json" };
import ib from "../../../avenlab-server/src/world/ibGround.json" with { type: "json" };
import apron from "../../../avenlab-server/src/world/ibShoreApron.json" with { type: "json" };
import { ibShoreInstallations, ibGroundInstallations, streetGroundInstallations, type SurfaceManifest } from "./regionalSurface.ts";
import { streetBlockIndex, streetBlockSize } from "../worldBuilder/roads/streetBlockStream.ts";

type Patch = { x: number; z: number; step: number; rows: number[][]; unitsPerMetre?: number };
type Span = { start: number; end: number; center: number };
type Tile = { patch: Patch; cols: Span; rows: Span };

// Each quad belongs to the block containing its midpoint. Adjacent blocks
// share the exact border samples, even if the grid straddles a block edge.
function spans(origin: number, step: number, cells: number) {
  const result: Span[] = [];
  for (let start = 0; start < cells;) {
    const center = origin + (start + .5) * step;
    const edge = (Math.floor(center / streetBlockSize) + 1) * streetBlockSize;
    const end = Math.min(cells, Math.ceil((edge - origin) / step - .5));
    result.push({ start, end, center });
    start = end;
  }
  return result;
}

function draw(tiles: Tile[]) {
  const positions: number[] = [], indices: number[] = [];
  for (const { patch, cols, rows } of tiles) {
    const { x, z, step, rows: heights, unitsPerMetre = 100 } = patch;
    const stride = cols.end - cols.start + 1;
    const ids = new Int32Array(stride * (rows.end - rows.start + 1)).fill(-1);
    function vertex(r: number, c: number) {
      const id = (r - rows.start) * stride + c - cols.start;
      if (ids[id] === -1) {
        ids[id] = positions.length / 3;
        positions.push(x + c * step, heights[r][c] / unitsPerMetre, z + r * step);
      }
      return ids[id];
    }
    for (let r = rows.start; r < rows.end; r++) {
      const north = heights[r], south = heights[r + 1];
      for (let c = cols.start; c < cols.end; c++) {
        if (north[c] === -32768 || north[c + 1] === -32768 ||
            south[c] === -32768 || south[c + 1] === -32768) continue;
        // Keep the native southwest-to-northeast diagonal on sloped cells.
        const nw = vertex(r, c), sw = vertex(r + 1, c);
        const ne = vertex(r, c + 1), se = vertex(r + 1, c + 1);
        indices.push(nw, sw, ne, ne, sw, se);
      }
    }
  }
  if (!indices.length) return [];
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return [{ layer: 1, reliefGround: true, geometry }];
}

export function streetGroundBlocks(patches: Patch[] = plan.patches) {
  const { blocks, add } = streetBlockIndex("street-ground", draw);
  for (const patch of patches) {
    const columns = spans(patch.x, patch.step, patch.rows[0].length - 1);
    for (const rows of spans(patch.z, patch.step, patch.rows.length - 1)) {
      for (const cols of columns) add(cols.center, rows.center, { patch, cols, rows });
    }
  }
  return blocks;
}

// A room running the previous native grid must keep its original mesh. The
// new half-centimetre samples can meet a 10 m edge at its exact midpoint.
export function installedStreetGroundBlocks(manifest: SurfaceManifest) {
  if (!streetGroundInstallations.has(manifest)) return;
  if (!ibGroundInstallations.has(manifest)) return streetGroundBlocks();
  const patches = ibShoreInstallations.has(manifest) ? [...ib.patches,...apron] : ib.patches;
  const extension = patches.map(p => ({ ...p, unitsPerMetre: ib.unitsPerMetre }));
  return streetGroundBlocks([...plan.patches, ...extension]);
}
