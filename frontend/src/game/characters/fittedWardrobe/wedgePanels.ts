import { BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute, Vector3 } from "three";

// Subdivide the long edges in the leather. Leave all other triangles and
// their vertex indices intact, including the shared insole and sidewall.
export function refineWedgePanels(source: BufferGeometry, panel: Set<number>, limit = .006) {
  if (panel.size) return refinePanelEdges(source, limit, undefined, panel);
}

// Select an edge by its two bind positions so adjacent triangles (including
// separate UV islands) agree on each split at the boundary of a moving panel.
export function refinePanelEdges(source: BufferGeometry, limit: number,
  region?: (a: Vector3, b: Vector3) => boolean, panel?: ReadonlySet<number>) {
  if (!Number.isFinite(limit) || limit <= 0 || Object.values(source.morphAttributes).some(attributes => attributes?.length)) return;
  const index = source.index, pos = source.getAttribute("position");
  const count = index?.count ?? pos.count;
  const midpoint = new Map<string, number>(), parents: [number, number][] = [];
  const positions = Array.from({ length: pos.count }, (_, i) => new Vector3().fromBufferAttribute(pos, i));
  function split(a: number, b: number) {
    const key = a < b ? a + "/" + b : b + "/" + a;
    let i = midpoint.get(key);
    if (i === undefined) {
      i = positions.length;
      parents.push([a, b]);
      positions.push(positions[a].clone().lerp(positions[b], .5));
      midpoint.set(key, i);
    }
    return i;
  }
  const triangles: number[] = [], offsets = new Map<number, number>();
  const boundaries = new Set([0, count, source.drawRange.start, source.drawRange.start + source.drawRange.count]);
  for (const group of source.groups) { boundaries.add(group.start); boundaries.add(group.start + group.count); }
  function lengthSquared(a: number, b: number) {
    const length = positions[a].distanceToSquared(positions[b]);
    return length > limit * limit && region && !region(positions[a], positions[b]) ? 0 : length;
  }
  function triangle(a: number, b: number, c: number) {
    const ab = lengthSquared(a, b), bc = lengthSquared(b, c);
    const ca = lengthSquared(c, a);
    if (Math.max(ab, bc, ca) <= limit * limit) { triangles.push(a, b, c); return; }
    if (bc > ab && bc >= ca) { triangle(b, c, a); return; }
    if (ca > ab && ca > bc) { triangle(c, a, b); return; }
    const m = split(a, b);
    triangle(a, m, c); triangle(m, b, c);
  }
  for (let i = 0; i < count; i += 3) {
    if (boundaries.has(i)) offsets.set(i, triangles.length);
    const a = index?.getX(i) ?? i, b = index?.getX(i+1) ?? i+1, c = index?.getX(i+2) ?? i+2;
    if (!panel || panel.has(i / 3)) triangle(a,b,c);
    else triangles.push(a,b,c);
  }
  if (!parents.length) return;
  offsets.set(count, triangles.length);
  const refined = new BufferGeometry().setIndex(triangles);
  refined.name = source.name;
  for (const [name, attribute] of Object.entries(source.attributes)) {
    if (name === "skinIndex" || name === "skinWeight") continue;
    const size = attribute.itemSize, out = new Float32Array(positions.length * size);
    for (let i = 0; i < pos.count; i++) for (let k = 0; k < size; k++) out[i*size+k] = attribute.getComponent(i,k);
    parents.forEach(([a,b], j) => {
      for (let k = 0; k < size; k++) out[(pos.count+j)*size+k] = (out[a*size+k] + out[b*size+k]) * .5;
    });
    refined.setAttribute(name, new Float32BufferAttribute(out,size));
  }
  const joints = source.getAttribute("skinIndex"), weights = source.getAttribute("skinWeight");
  if (joints && weights) {
    const ids = new Uint16Array(positions.length*4), influence = new Float32Array(ids.length);
    for (let i = 0; i < pos.count; i++) for (let k = 0; k < 4; k++) {
      ids[i*4+k] = joints.getComponent(i,k); influence[i*4+k] = weights.getComponent(i,k);
    }
    parents.forEach(([a,b], j) => {
      const mix = new Map<number, number>();
      for (const i of [a,b]) for (let k = 0; k < 4; k++) {
        const id = ids[i*4+k], w = influence[i*4+k];
        if (w) mix.set(id, (mix.get(id) ?? 0) + w);
      }
      const sorted = [...mix].sort((x,y) => y[1]-x[1]).slice(0,4);
      const sum = sorted.reduce((total, pair) => total+pair[1],0);
      sorted.forEach(([id,w], k) => { ids[(pos.count+j)*4+k] = id; influence[(pos.count+j)*4+k] = w/sum; });
    });
    refined.setAttribute("skinIndex", new Uint16BufferAttribute(ids,4));
    refined.setAttribute("skinWeight", new Float32BufferAttribute(influence,4));
  }
  for (const group of source.groups) {
    const start = offsets.get(group.start)!;
    refined.addGroup(start, offsets.get(group.start+group.count)!-start,group.materialIndex);
  }
  const start = offsets.get(source.drawRange.start) ?? 0;
  refined.setDrawRange(start, (offsets.get(source.drawRange.start+source.drawRange.count) ?? triangles.length)-start);
  return refined;
}
