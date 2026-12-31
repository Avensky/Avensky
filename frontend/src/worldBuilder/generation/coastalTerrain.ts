import type {LayoutObject, V3} from '../document/layoutDocument.ts';

// Measured from the water datum to the top of the seabed, in metres.
export const DOCK_DEPTH = 52;

// New waterfronts have a continuous physical beach and bed. Only skip the
// legacy slab for an open-water tile that the same district still covers.
function hasWaterfrontBed(water: LayoutObject, byId: Map<string, LayoutObject>) {
  const match = /^(.*)waterfront-(?:seaward|water-\d+)$/.exec(water.id);
  if (!match) return false;
  const angle = water.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  const epsilon = .0001; // normalised terrain points round to seven decimal places
  type TerrainRow = [z: number, left: number, right: number, leftY: number, rightY: number];
  function rows(item: LayoutObject | undefined) {
    if (!item?.solid || !item.terrain || item.piece !== 'terrain-grid' || item.yaw !== water.yaw) return [];
    const {columns, points} = item.terrain;
    const dx = item.position[0] - water.position[0], dz = item.position[2] - water.position[2];
    const x0 = c * dx - s * dz, z0 = s * dx + c * dz;
    const spans: TerrainRow[] = [];
    for (let i = 0; i < points.length; i += columns) {
      const row = points.slice(i, i + columns), z = z0 + row[0][2] * item.size[2];
      if (z <= (spans.at(-1)?.[0] ?? -Infinity) || row.some(([x,,w], j) =>
          Math.abs((w - row[0][2]) * item.size[2]) > epsilon || (j > 0 && x <= row[j - 1][0]))) return [];
      const left = row[0], right = row[columns - 1];
      spans.push([z, x0 + left[0] * item.size[0], x0 + right[0] * item.size[0],
        item.position[1] + left[1] * item.size[1], item.position[1] + right[1] * item.size[1]]);
    }
    return spans;
  }
  const floor = byId.get(match[1] + 'waterfront-bed');
  if (!floor || floor.position[1] + floor.size[1] >= water.position[1] + water.size[1]) return false;
  const beach = rows(byId.get(match[1] + 'waterfront-beach')), bed = rows(floor);
  if (!beach.length || beach.length !== bed.length) return false;
  const spans: V3[] = [];
  for (const [i, [z, left, seam,, seamY]] of beach.entries()) {
    if (Math.abs(z - bed[i][0]) > epsilon || Math.abs(seam - bed[i][1]) > epsilon ||
        Math.abs(seamY - bed[i][3]) > epsilon) return false;
    spans.push([z, left, bed[i][2]]);
  }
  const halfX = water.size[0] / 2, halfZ = water.size[2] / 2;
  if (spans[0][0] > -halfZ + epsilon || spans.at(-1)![0] < halfZ - epsilon) return false;
  for (let i = 1; i < spans.length; i++) {
    const a = spans[i - 1], b = spans[i];
    if (a[0] > halfZ || b[0] < -halfZ) continue;
    // The two outer edges are linear between terrain rows, so their extrema
    // within this tile occur at these two (possibly clipped) section ends.
    for (const z of [Math.max(a[0], -halfZ), Math.min(b[0], halfZ)]) {
      const t = (z - a[0]) / (b[0] - a[0]);
      if (a[1] + (b[1] - a[1]) * t > -halfX + epsilon ||
          a[2] + (b[2] - a[2]) * t < halfX - epsilon) return false;
    }
  }
  return true;
}

// A bounded inland lake can supply its calm water runs to create the same continuous bed.
export function coastalTerrain(objects: LayoutObject[], waters = objects.filter(o => o.piece === 'coastal-water-visual')) {
  if (!waters.length) return;
  const byId = new Map(objects.map(o => [o.id, o]));
  waters = waters.filter(water => !hasWaterfrontBed(water, byId));
  if (!waters.length) return;
  const beds = objects.filter(o => o.piece === 'harbor-seabed');
  const floor = Math.min(...waters.map(o => o.position[1] - DOCK_DEPTH),
    ...beds.map(o => o.position[1] + o.size[1]));

  for (const item of objects) {
    const shore = item.piece === 'coastal-land' || item.piece === 'coastal-land-bridge';
    const pile = item.piece === 'harbor-column' && item.id.startsWith('col-');
    if ((!shore && !pile) || item.position[1] <= floor) continue;
    const top = item.position[1] + item.size[1];
    item.position[1] = floor;
    item.size[1] = top - floor;
  }
  for (const water of waters) {
    const id = 'bed-' + water.id;
    const old = byId.get(id);
    if (old) {
      if (old.piece === 'harbor-seabed') old.position[1] = floor - old.size[1];
      continue;
    }
    const [x, , z] = water.position;
    objects.push({id, piece: 'harbor-seabed', name: 'Seafloor', position: [x, floor - 1, z],
      yaw: water.yaw, size: [water.size[0], 1, water.size[2]], color: '#515354', solid: true, locked: false,
      parts: [{shape: 'box', position: [0, .5, 0], size: [1, 1, 1]}]});
  }
}
