import { BufferAttribute, BufferGeometry, Triangle, Vector3, type SkinnedMesh } from "three";

type Border = { geometry: BufferGeometry; vertex: number; inside: readonly number[]; point: Vector3;
  uv?: readonly [number, number]; tangent?: readonly [number, number, number, number] };
type Pattern = { u: readonly [number, number]; v: readonly [number, number]; side: -1 | 1;
  width?: number; bottom?: number; excludeEdgeU?: readonly [number, number] };
type Seam = { left: Border[]; right: Border[] };

/** The seam's UV borders remain stable in both exports, including their decimated vertices. */
function border(geometry: BufferGeometry, pattern: Pattern): Border[] {
  const position = geometry.getAttribute("position"), uv = geometry.getAttribute("uv"), index = geometry.getIndex();
  if (!position || !uv || !index) return [];
  const keys = new Map<string, number>(), canonical = new Uint32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].map(value => Math.round(value * 1e5)).join(",");
    if (!keys.has(key)) keys.set(key, i);
    canonical[i] = keys.get(key)!;
  }
  const edges = new Map<string, { a: number; b: number; inside: number; count: number }>();
  for (let i = 0; i < index.count; i += 3) {
    const face = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    for (let k = 0; k < 3; k++) {
      const a = face[k], b = face[(k + 1) % 3], ca = canonical[a], cb = canonical[b];
      const key = ca < cb ? `${ca},${cb}` : `${cb},${ca}`;
      const edge = edges.get(key);
      if (edge) edge.count++;
      else edges.set(key, { a, b, inside: face[(k + 2) % 3], count: 1 });
    }
  }
  const inside = new Map<number, number[]>();
  for (const edge of edges.values()) {
    if (edge.count !== 1) continue;
    if (pattern.excludeEdgeU && [edge.a, edge.b].every(i =>
      uv.getX(i) >= pattern.excludeEdgeU![0] && uv.getX(i) <= pattern.excludeEdgeU![1])) continue;
    for (const i of [edge.a, edge.b]) {
      if (uv.getX(i) < pattern.u[0] || uv.getX(i) > pattern.u[1]
        || uv.getY(i) < pattern.v[0] || uv.getY(i) > pattern.v[1]
        || Math.abs(position.getX(i)) > (pattern.width ?? .035) || position.getZ(i) < .04
        || position.getY(i) < (pattern.bottom ?? .58) || position.getY(i) > 1.11) continue;
      const vertices = inside.get(i) ?? [];
      vertices.push(edge.inside); inside.set(i, vertices);
    }
  }
  const vertices = [...inside.keys()].sort((a, b) => position.getY(b) - position.getY(a));
  const point = new Vector3(), direction = new Vector3(), tangent = new Vector3(), scratch = new Vector3();
  return vertices.map((vertex, row) => {
    point.fromBufferAttribute(position, vertex);
    tangent.fromBufferAttribute(position, vertices[Math.min(vertices.length - 1, row + 1)])
      .sub(scratch.fromBufferAttribute(position, vertices[Math.max(0, row - 1)])).normalize();
    direction.set(pattern.side, 0, 0);
    for (const neighbor of inside.get(vertex)!) {
      scratch.fromBufferAttribute(position, neighbor).sub(point);
      scratch.addScaledVector(tangent, -scratch.dot(tangent));
      scratch.y = 0;
      if (scratch.x * pattern.side > 1e-6) { direction.copy(scratch).normalize(); break; }
    }
    // A small underlap stays beneath each existing flap. Keep its edge's skin
    // weights, so walking carries the overlap with that same cloth border.
    point.addScaledVector(direction, .0018);
    point.z -= .0006;
    return { geometry, vertex, inside: inside.get(vertex)!, point: point.clone() };
  });
}

/** Extend one fabric UV chart across its small trim join, retaining each side's skinning. */
function fabricAppearance(fabric: Border[], trim: Border[]) {
  if (fabric.length < 3 || trim.length < 3) return false;
  const p = fabric[0].geometry.getAttribute("position"), uv = fabric[0].geometry.getAttribute("uv");
  const tangent = fabric[0].geometry.getAttribute("tangent");
  if (!p || !uv || !tangent || uv.itemSize !== 2 || tangent.itemSize !== 4
    || uv.normalized || tangent.normalized || !(uv.array instanceof Float32Array) || !(tangent.array instanceof Float32Array)
    || [...fabric, ...trim].some(entry => entry.geometry.getAttribute("normal")?.itemSize !== 3)) return false;
  for (const lip of [fabric, trim]) {
    const last = lip.at(-1)!;
    last.point.fromBufferAttribute(last.geometry.getAttribute("position"), last.vertex);
  }
  const a = new Vector3(), b = new Vector3(), axis = new Vector3(), point = new Vector3(), offset = new Vector3();
  const triangle = new Triangle(), bary = new Vector3(), normal = new Vector3(), direction = new Vector3();
  for (const entry of [...fabric, ...trim]) {
    point.fromBufferAttribute(entry.geometry.getAttribute("position"), entry.vertex);
    let nearest: { first: Border; second: Border; along: number; distance: number } | undefined;
    for (let row = 1; row < fabric.length; row++) {
      const first = fabric[row - 1], second = fabric[row];
      a.fromBufferAttribute(p, first.vertex); b.fromBufferAttribute(p, second.vertex); axis.copy(b).sub(a);
      const along = Math.max(0, Math.min(1, offset.copy(point).sub(a).dot(axis) / Math.max(axis.lengthSq(), 1e-12)));
      const distance = offset.copy(a).addScaledVector(axis, along).distanceTo(point);
      if (!nearest || distance < nearest.distance) nearest = { first, second, along, distance };
    }
    if (!nearest || nearest.distance > .006) return false;
    const { first, second, along } = nearest;
    const inside = [...first.inside, ...second.inside].find(vertex => {
      triangle.setFromAttributeAndIndices(p, first.vertex, second.vertex, vertex);
      return triangle.getArea() > 1e-12;
    });
    if (inside === undefined) return false;
    if (!triangle.getBarycoord(entry.point, bary)) return false;
    const ids = [first.vertex, second.vertex, inside], amounts = [bary.x, bary.y, bary.z];
    entry.uv = [ids.reduce((sum, i, k) => sum + uv.getX(i) * amounts[k], 0),
      ids.reduce((sum, i, k) => sum + uv.getY(i) * amounts[k], 0)];
    normal.fromBufferAttribute(entry.geometry.getAttribute("normal"), entry.vertex).normalize();
    direction.fromBufferAttribute(tangent, first.vertex).lerp(offset.fromBufferAttribute(tangent, second.vertex), along);
    direction.addScaledVector(normal, -direction.dot(normal)).normalize();
    entry.tangent = [direction.x, direction.y, direction.z, tangent.getW(first.vertex)];
  }
  return true;
}

function backing(source: BufferGeometry, seams: Seam[], id: string) {
  const index = source.getIndex(), position = source.getAttribute("position");
  if (!index || !position || !source.hasAttribute("skinIndex") || !source.hasAttribute("skinWeight")) return;
  const entries: Border[] = [], offset = position.count, faces = Array.from(index.array);
  let sewn = 0;
  const a = new Vector3(), b = new Vector3(), normal = new Vector3();
  const append = (ia: number, ib: number, ic: number) => {
    a.copy(entries[ib].point).sub(entries[ia].point);
    b.copy(entries[ic].point).sub(entries[ia].point);
    if (normal.crossVectors(a, b).lengthSq() > 1e-18) faces.push(offset + ia, offset + ib, offset + ic);
  };
  for (const { left, right } of seams) {
    if (left.length < 3 || right.length < 3) continue;
    left.sort((a, b) => b.point.y - a.point.y); right.sort((a, b) => b.point.y - a.point.y);
    const height = Math.min(left[0].point.y, right[0].point.y) - Math.max(left.at(-1)!.point.y, right.at(-1)!.point.y);
    if (height < .25 || height > .55 || left.length + right.length > 192
      || Math.abs(left[0].point.y - right[0].point.y) > .01) continue;
    // Overlap the closed upper tip and sew the exact hem endpoints. Their
    // original skinning keeps the closing hem edge coincident during a stride.
    const top = Math.max(left[0].point.y, right[0].point.y) + .002;
    for (const lip of [left, right]) {
      const first = lip[0], last = lip.at(-1)!;
      lip.unshift({ ...first, point: first.point.clone().setY(top) });
      last.point.fromBufferAttribute(last.geometry.getAttribute("position"), last.vertex);
    }
    const start = entries.length;
    entries.push(...left, ...right); sewn++;
    let l = 0, r = 0;
    while (l + 1 < left.length || r + 1 < right.length) {
      if (r + 1 === right.length || (l + 1 < left.length && left[l + 1].point.y >= right[r + 1].point.y)) {
        append(start + l, start + l + 1, start + left.length + r); l++;
      } else { append(start + l, start + left.length + r + 1, start + left.length + r); r++; }
    }
  }
  if (faces.length === index.count) return;
  const result = source.clone();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    if (!("isBufferAttribute" in attribute && attribute.isBufferAttribute)
      || entries.some(entry => {
        const donor = entry.geometry.getAttribute(name);
        return !donor || !("isBufferAttribute" in donor && donor.isBufferAttribute)
          || donor.itemSize !== attribute.itemSize || donor.normalized !== attribute.normalized
          // Sleeve preparation widens the body's joint indices, while its
          // untouched trim may retain the export's byte-sized indices.
          || (donor.array.constructor !== attribute.array.constructor
            && !(name === "skinIndex" && !donor.normalized && donor.array instanceof Uint8Array
              && (attribute.array instanceof Uint16Array || attribute.array instanceof Uint32Array)));
      })) { result.dispose(); return; }
    const original = attribute as BufferAttribute, values = Array.from(original.array);
    for (const entry of entries) {
      if (name === "position") values.push(entry.point.x, entry.point.y, entry.point.z);
      else if (name === "uv" && entry.uv) values.push(...entry.uv);
      else if (name === "tangent" && entry.tangent) values.push(...entry.tangent);
      else {
        const donor = entry.geometry.getAttribute(name) as BufferAttribute;
        for (let channel = 0; channel < original.itemSize; channel++) values.push(donor.array[entry.vertex * donor.itemSize + channel]);
      }
    }
    const ArrayType = original.array.constructor as new (values: ArrayLike<number>) => typeof original.array;
    result.setAttribute(name, new BufferAttribute(new ArrayType(values), original.itemSize, original.normalized));
  }
  result.setIndex(faces);
  result.userData = { ...result.userData, kaftanFrontBacking: { id, sourceVertices: offset, sourceIndices: index.count, seams: sewn } };
  result.computeBoundingBox(); result.computeBoundingSphere();
  return result;
}

/** After contour fitting: back the narrow front seam without flattening its original pleats. */
export function fitKaftanFrontPanels(meshes: readonly SkinnedMesh[], id: string): BufferGeometry[] {
  const style = /^medieval-kaftan-(03|05)$/.exec(id)?.[1];
  if (!style) return [];
  const fabric = meshes.find(mesh => mesh.name === `CLOTH_KAFTAN_${style}_BODY_FABRIC`);
  const trim = meshes.find(mesh => mesh.name === `CLOTH_KAFTAN_${style}_BODY_TRIM`);
  if (!fabric || !trim || fabric.geometry.userData.kaftanFrontBacking) return [];
  let left: Border[], right: Border[];
  const joins: Seam[] = [];
  if (style === "03") {
    // The pointed opening is covered by two folded trim flaps. Back their
    // inner edges, preserving the much wider fabric opening and its relief.
    left = border(trim.geometry, { u: [.7135, .7157], v: [.185, .4385], side: -1 });
    right = border(trim.geometry, { u: [.7203, .7227], v: [.185, .4385], side: 1 });
    // Its outer joins have different edge chords in the two exports. Back
    // only those narrow joins; keep both exterior folded panels untouched.
    for (const side of [-1, 1] as const) {
      const fabricLip = border(fabric.geometry, { u: side < 0 ? [.165, .1923] : [.192, .2171],
        v: [.769, .996], side, width: .065, bottom: .633 });
      const trimLip = border(trim.geometry, { u: side < 0 ? [.689, .7157] : [.7203, .747],
        v: [.185, .414], side: side < 0 ? 1 : -1, width: .065, bottom: .633,
        excludeEdgeU: side < 0 ? [.7135, .7157] : [.7203, .7227] });
      if (fabricAppearance(fabricLip, trimLip)) joins.push(side < 0
        ? { left: fabricLip, right: trimLip } : { left: trimLip, right: fabricLip });
    }
  } else {
    // The placket has its own center opening, which continues through the hem binding.
    left = border(fabric.geometry, { u: [.563, .5671], v: [.645, .9585], side: -1 });
    right = border(fabric.geometry, { u: [.5671, .5701], v: [.645, .9585], side: 1 });
    left.push(...border(trim.geometry, { u: [.561, .5632], v: [.958, .9755], side: -1 }));
    right.push(...border(trim.geometry, { u: [.571, .573], v: [.958, .9755], side: 1 }));
  }
  const fitted = backing(fabric.geometry, [{ left, right }, ...joins], id);
  if (!fitted) return [];
  fabric.geometry = fitted;
  return [fitted];
}
