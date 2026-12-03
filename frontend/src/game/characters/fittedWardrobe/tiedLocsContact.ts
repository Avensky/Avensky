import { type BufferGeometry, Vector3 } from "three";

// RCut_08 uses two concentric tubes and two crossed strand cards per loc.
// Follow index connectivity so the fit survives meshoptimizer vertex reordering.
function frontIslands(source: BufferGeometry, origin: Vector3) {
  const index = source.index, position = source.getAttribute("position"), uv = source.getAttribute("uv");
  if (!index || index.count % 3 || position?.itemSize !== 3 || uv?.itemSize !== 2 || uv.count !== position.count) return;
  const parent = Int32Array.from({ length: position.count }, (_, i) => i);
  function root(i: number) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (Math.min(a, b, c) < 0 || Math.max(a, b, c) >= parent.length) return;
    const first = root(a);
    parent[root(b)] = parent[root(c)] = first;
  }
  const groups = new Map<number, number[]>();
  for (let i = 0; i < parent.length; i++) {
    const id = root(i);
    let group = groups.get(id);
    if (!group) groups.set(id, group = []);
    group.push(i);
  }

  const islands = [];
  const vertex = new Vector3();
  for (const ids of groups.values()) {
    // The loose bundle behind the tie never reaches forward of this plane.
    if (!ids.some(i => position.getZ(i) > origin.z + .045)) continue;
    if (ids.length !== 39 && ids.length !== 99) return;
    const width = ids.length === 39 ? 3 : 7;
    ids.sort((a, b) => uv.getY(b) - uv.getY(a)); // highest V at the forehead
    const centers = Array.from({ length: 12 }, (_, row) => {
      const center = new Vector3();
      for (let i = 0; i < width; i++) center.add(vertex.fromBufferAttribute(position, ids[row * width + i]));
      return center.divideScalar(width).sub(origin);
    });
    const core = width === 7 && ids.some(i => uv.getX(i) < .35);
    islands.push({ ids, width, centers, core });
  }
  return islands;
}

// Desired center clearance (m) from hairline to crown. Sink the transparent
// starting ring just enough for the first visible fibers to meet the skin.
const swept = [-.003, .003, .0055, .006, .006, .0055, .005, .0045];
const temples = [-.003, .0035, .009, .014, .018];

export function fitTiedLocs(source: BufferGeometry, origin: Vector3, radius: (unit: Vector3) => number) {
  const islands = frontIslands(source, origin);
  if (islands?.length !== 68) return;
  const cores = islands.filter(island => island.core);
  if (cores.length !== 17) return;
  const position = source.getAttribute("position"), moved = position.clone();
  const unit = new Vector3(), vertex = new Vector3(), delta = new Vector3();
  for (const island of islands) {
    // Match each shell and card to its tube by the path of the loc. Translate
    // entire rings together so a thinner fit keeps the original cross section.
    const distance = (core: typeof island) => core.centers[3].distanceToSquared(island.centers[3])
      + core.centers[6].distanceToSquared(island.centers[6]);
    const { centers } = cores.reduce((best, next) => distance(next) < distance(best) ? next : best);
    const hanging = centers[6].y < 0;
    const profile = hanging ? temples : swept;
    const side = Math.sign(centers[0].x);
    // Bring both hanging locs back toward the temples. Translate the free
    // length rigidly, including its end cap, so its curve is preserved.
    const rows = hanging ? profile.length + 1 : centers.length;
    for (let row = 0; row < rows; row++) {
      const free = hanging && row === profile.length;
      const center = centers[row];
      delta.set(0, 0, 0);
      if (hanging) delta.set(side * .004, 0, -.021);
      if (!free) {
        unit.copy(center).add(delta);
        const length = unit.length();
        unit.normalize();
        const skin = radius(unit);
        if (!(skin > 0) || !Number.isFinite(skin)) return;
        // Keep a little of the original variation under the tie.
        const gap = length - skin;
        const target = profile[row] ?? .0045 + .35 * Math.max(0, gap - .0045);
        delta.addScaledVector(unit, target - gap);
      }
      const end = free ? island.ids.length : (row + 1) * island.width;
      for (let k = row * island.width; k < end; k++) {
        const i = island.ids[k];
        vertex.fromBufferAttribute(position, i).add(delta);
        moved.setXYZ(i, vertex.x, vertex.y, vertex.z);
      }
    }
  }
  return moved;
}
