import { BufferAttribute, BufferGeometry, DoubleSide, MathUtils, Ray, Vector3, type SkinnedMesh } from "three";
import { MeshBVH } from "three-mesh-bvh";
import { rebuildShortSkirtFabricNormals as rebuildClothNormals } from "./shortSkirtFabric";

const centerZ = .018, directions = 36, low = .80, step = .025, rows = 26;
type Offset = (x: number, y: number, z: number) => number;
const cubic = (a: number, b: number, c: number, d: number, t: number) =>
  b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

function surface(geometry: BufferGeometry) {
  const position = geometry.getAttribute("position"), index = geometry.getIndex();
  if (!position || !index) return;
  // BVH construction sorts indices. Never give it a cached GLB's index buffer.
  const copy = new BufferGeometry().setAttribute("position", position).setIndex(index.clone());
  return { geometry: copy, tree: new MeshBVH(copy) };
}

function move(point: Vector3, offset: Offset) {
  const radius = Math.hypot(point.x, point.z - centerZ);
  if (radius < .01) return point;
  const scale = Math.max(.02, radius + offset(point.x, point.y, point.z)) / radius;
  point.x *= scale;
  point.z = centerZ + (point.z - centerZ) * scale;
  return point;
}

/** One smooth displacement for the whole bodice, including its separate seams and accessories. */
function contourField(body: BufferGeometry, fabric: BufferGeometry): Offset | undefined {
  const skin = surface(body), cloth = surface(fabric);
  if (!skin || !cloth) { skin?.geometry.dispose(); cloth?.geometry.dispose(); return; }
  const values = new Float64Array(rows * directions), ray = new Ray();
  const radius = (tree: MeshBVH, y: number, angle: number, outer: boolean) => {
    ray.origin.set(0, y, centerZ); ray.direction.set(Math.sin(angle), 0, Math.cos(angle));
    const hits = tree.raycast(ray, DoubleSide, 0, outer ? .25 : .45);
    if (!hits.length) return;
    return outer ? Math.max(...hits.map(hit => hit.distance)) : Math.min(...hits.map(hit => hit.distance));
  };
  for (let row = 0; row < rows; row++) {
    const y = low + row * step, samples: (number | undefined)[] = [];
    for (let angle = 0; angle < directions; angle++) {
      // Below the hips the cloth continues as a skirt; it must not trace the gap between the legs.
      const b = radius(skin.tree, Math.max(.90, y), angle * 2 * Math.PI / directions, true);
      const c = radius(cloth.tree, y, angle * 2 * Math.PI / directions, false);
      samples.push(b === undefined || c === undefined ? undefined : MathUtils.clamp(b + .016 - c, -.045, .020));
    }
    for (let angle = 0; angle < directions; angle++) {
      let value = samples[angle];
      // Fill a neckline or front-opening ray from its neighboring cloth, without closing the opening.
      for (let distance = 1; value === undefined && distance < directions; distance++) {
        const a = samples[(angle - distance + directions) % directions], b = samples[(angle + distance) % directions];
        value = a === undefined ? b : b === undefined ? a : (a + b) / 2;
      }
      values[row * directions + angle] = value ?? 0;
    }
  }
  skin.geometry.dispose(); cloth.geometry.dispose();
  // Average the foundation, not the authored cloth vertices: pleats retain their local relief.
  for (let pass = 0; pass < 2; pass++) {
    const source = values.slice();
    for (let row = 0; row < rows; row++) for (let angle = 0; angle < directions; angle++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let da = -1; da <= 1; da++) {
        const weight = (dy === 0 ? 2 : 1) * (da === 0 ? 2 : 1);
        sum += source[MathUtils.clamp(row + dy, 0, rows - 1) * directions + (angle + da + directions) % directions] * weight;
      }
      values[row * directions + angle] = sum / 16;
    }
  }
  return (x, y, z) => {
    const fade = MathUtils.smoothstep(y, .82, .96) * (1 - MathUtils.smoothstep(y, 1.28, 1.42));
    if (!fade) return 0;
    const angle = ((Math.atan2(x, z - centerZ) + 2 * Math.PI) % (2 * Math.PI)) * directions / (2 * Math.PI);
    const column = Math.floor(angle), along = angle - column;
    const height = MathUtils.clamp((y - low) / step, 0, rows - 1), row = Math.floor(height);
    const sample = (r: number) => {
      const base = MathUtils.clamp(r, 0, rows - 1) * directions;
      return cubic(values[base + (column - 1 + directions) % directions], values[base + column],
        values[base + (column + 1) % directions], values[base + (column + 2) % directions], along);
    };
    return MathUtils.clamp(cubic(sample(row - 1), sample(row), sample(row + 1), sample(row + 2), height - row), -.045, .020) * fade;
  };
}

/** Fair 01's broad hip foundation while retaining each fold's distance from that foundation. */
function fairHipField(body: BufferGeometry, fabric: BufferGeometry, base: Offset): Offset {
  const skin = surface(body), cloth = surface(fabric);
  if (!skin || !cloth) { skin?.geometry.dispose(); cloth?.geometry.dispose(); return base; }
  const start = .68, spacing = .01, heightCount = 47;
  const foundation = new Float64Array(heightCount * directions), inward = new Float64Array(foundation.length);
  const ray = new Ray();
  for (let row = 0; row < heightCount; row++) {
    const y = start + row * spacing, samples: (number | undefined)[] = [];
    for (let column = 0; column < directions; column++) {
      const angle = column * 2 * Math.PI / directions, x = Math.sin(angle), z = Math.cos(angle);
      ray.direction.set(x, 0, z); ray.origin.set(0, y, centerZ);
      const hits = cloth.tree.raycast(ray, DoubleSide, 0, .45);
      const radius = hits.length ? Math.min(...hits.map(hit => hit.distance)) : undefined;
      const fitted = radius === undefined ? undefined : radius + base(x * radius, y, centerZ + z * radius);
      samples.push(fitted);
      ray.origin.y = Math.max(.90, y);
      const bodyHits = skin.tree.raycast(ray, DoubleSide, 0, .25);
      inward[row * directions + column] = fitted === undefined || !bodyHits.length ? -.0075
        : Math.max(-.0075, Math.min(0, Math.max(...bodyHits.map(hit => hit.distance)) + .008 - fitted));
    }
    for (let column = 0; column < directions; column++) {
      let value = samples[column];
      for (let distance = 1; value === undefined && distance < directions; distance++) {
        const a = samples[(column - distance + directions) % directions], b = samples[(column + distance) % directions];
        value = a === undefined ? b : b === undefined ? a : (a + b) / 2;
      }
      foundation[row * directions + column] = value ?? 0;
    }
  }
  skin.geometry.dispose(); cloth.geometry.dispose();
  // Average neighboring rays before fairing in height; narrow pleats are not the foundation.
  for (let pass = 0; pass < 2; pass++) {
    const source = foundation.slice();
    for (let row = 0; row < heightCount; row++) for (let column = 0; column < directions; column++) {
      const offset = row * directions;
      foundation[offset + column] = (source[offset + (column - 1 + directions) % directions]
        + 2 * source[offset + column] + source[offset + (column + 1) % directions]) / 4;
    }
  }
  const correction = new Float64Array(foundation.length), weights = [1, 8, 28, 56, 70, 56, 28, 8, 1];
  for (let row = 0; row < heightCount; row++) for (let column = 0; column < directions; column++) {
    let fair = 0;
    for (let tap = -4; tap <= 4; tap++)
      fair += foundation[MathUtils.clamp(row + tap * 2, 0, heightCount - 1) * directions + column] * weights[tap + 4] / 256;
    const index = row * directions + column;
    correction[index] = MathUtils.clamp(fair - foundation[index], inward[index], .0075);
  }
  return (x, y, z) => {
    const original = base(x, y, z), theta = Math.atan2(x, z - centerZ);
    const amount = MathUtils.smoothstep(y, .76, .84) * (1 - MathUtils.smoothstep(y, 1.00, 1.05))
      * (1 - MathUtils.smoothstep(Math.cos(theta), .75, .95));
    if (!amount) return original;
    const angle = ((theta + 2 * Math.PI) % (2 * Math.PI)) * directions / (2 * Math.PI), column = Math.floor(angle);
    const height = MathUtils.clamp((y - start) / spacing, 0, heightCount - 1), row = Math.floor(height);
    const sample = (r: number) => {
      const offset = MathUtils.clamp(r, 0, heightCount - 1) * directions;
      return cubic(correction[offset + (column - 1 + directions) % directions], correction[offset + column],
        correction[offset + (column + 1) % directions], correction[offset + (column + 2) % directions], angle - column);
    };
    return original + MathUtils.clamp(cubic(sample(row - 1), sample(row), sample(row + 1), sample(row + 2), height - row), -.0075, .0075) * amount;
  };
}

/** Append a few bend vertices, retaining every original vertex index for the sleeve seam lookup. */
function refineBends(source: BufferGeometry, offset: Offset, detail = false, fairHips = false) {
  if (!source.index || source.groups.length || Object.keys(source.morphAttributes).length
    || Object.values(source.attributes).some(attribute => !("isBufferAttribute" in attribute && attribute.isBufferAttribute))) return;
  const attributes = Object.entries(source.attributes) as [string, BufferAttribute][];
  const arrays = Object.fromEntries(attributes.map(([name, attribute]) => [name, Array.from(attribute.array)]));
  let faces = Array.from(source.index.array), changed = false;
  const edges = new Map<string, number>(), key = (a: number, b: number) => a < b ? `${a},${b}` : `${b},${a}`;
  const locations: string[] = [];
  const location = (vertex: number) => locations[vertex] ??= [0, 1, 2]
    .map(axis => Math.round(arrays.position[vertex * 3 + axis] * 1e6)).join(",");
  const seamEdge = (a: number, b: number) => {
    const start = location(a), end = location(b);
    return start < end ? `${start};${end}` : `${end};${start}`;
  };
  const sourceCount = source.getAttribute("position").count;
  const limit = detail ? Math.min(1600, Math.max(512, sourceCount * 2)) : Math.min(1200, Math.max(256, Math.ceil(sourceCount * .6)));
  function middle(a: number, b: number) {
    const edge = key(a, b), existing = edges.get(edge);
    if (existing !== undefined) return existing;
    const index = arrays.position.length / 3;
    edges.set(edge, index);
    for (const [name, attribute] of attributes) {
      if (name === "skinIndex" || name === "skinWeight") continue;
      const values = arrays[name], size = attribute.itemSize;
      for (let channel = 0; channel < size; channel++) values.push((values[a * size + channel] + values[b * size + channel]) / 2);
      if (name === "normal" || name === "tangent") {
        const start = index * size, length = Math.hypot(values[start], values[start + 1], values[start + 2]);
        if (length > 1e-9) for (let channel = 0; channel < 3; channel++) values[start + channel] /= length;
        if (name === "tangent") values[start + 3] = values[a * size + 3];
      }
    }
    if (arrays.skinIndex && arrays.skinWeight) {
      const weights = new Map<number, number>();
      for (const vertex of [a, b]) for (let channel = 0; channel < 4; channel++) {
        const joint = arrays.skinIndex[vertex * 4 + channel], weight = arrays.skinWeight[vertex * 4 + channel] * .5;
        weights.set(joint, (weights.get(joint) ?? 0) + weight);
      }
      const ranked = [...weights].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4);
      const sum = ranked.reduce((total, influence) => total + influence[1], 0);
      for (let channel = 0; channel < 4; channel++) {
        arrays.skinIndex.push(ranked[channel]?.[0] ?? 0);
        arrays.skinWeight.push(sum ? (ranked[channel]?.[1] ?? 0) / sum : 0);
      }
    }
    return index;
  }
  const aPoint = new Vector3(), bPoint = new Vector3(), cPoint = new Vector3(), center = new Vector3();
  const aFit = new Vector3(), bFit = new Vector3(), cFit = new Vector3(), u = new Vector3(), v = new Vector3(), normal = new Vector3();
  function bendsAcrossFace(a: number, b: number, c: number) {
    aPoint.fromArray(arrays.position, 3 * a); bPoint.fromArray(arrays.position, 3 * b); cPoint.fromArray(arrays.position, 3 * c);
    center.copy(aPoint).add(bPoint).add(cPoint).multiplyScalar(1 / 3);
    move(aFit.copy(aPoint), offset); move(bFit.copy(bPoint), offset); move(cFit.copy(cPoint), offset);
    normal.crossVectors(bFit.sub(aFit), cFit.sub(aFit));
    if (normal.lengthSq() < 1e-20) return false;
    u.copy(bPoint).sub(aPoint).normalize(); v.copy(cPoint).sub(aPoint).normalize();
    move(aFit.copy(center).addScaledVector(u, -.00001), offset); move(bFit.copy(center).addScaledVector(u, .00001), offset);
    u.copy(bFit).sub(aFit);
    move(aFit.copy(center).addScaledVector(v, -.00001), offset); move(bFit.copy(center).addScaledVector(v, .00001), offset);
    v.copy(bFit).sub(aFit);
    return cFit.crossVectors(u, v).dot(normal) <= 0;
  }
  for (let pass = 0; pass < 8; pass++) {
    const marked = new Set<string>();
    for (let face = 0; face < faces.length; face += 3) {
      const a = faces[face], b = faces[face + 1], c = faces[face + 2];
      const heights = [a, b, c].map(vertex => arrays.position[3 * vertex + 1]);
      if (Math.max(...heights) < (detail ? .65 : fairHips ? .76 : .82) || Math.min(...heights) > (detail ? 1.40 : 1.30)) continue;
      const heightLimit = fairHips && Math.max(...heights) > .76 && Math.min(...heights) < 1.05 ? .04 : .08;
      const bent = bendsAcrossFace(a, b, c);
      let longest: string | undefined, length = -1;
      for (const [start, end] of [[a, b], [b, c], [c, a]]) {
        if (Math.abs(arrays.position[3 * start + 1] - arrays.position[3 * end + 1]) > heightLimit) marked.add(seamEdge(start, end));
        const distance = [0, 1, 2].reduce((sum, axis) => sum + (arrays.position[3 * start + axis] - arrays.position[3 * end + axis]) ** 2, 0);
        // A coarse belt chord can cut through a hip fold even when its end vertices clear it.
        if (detail && distance > .025 ** 2) marked.add(seamEdge(start, end));
        if (bent) {
          if (distance > length) { length = distance; longest = seamEdge(start, end); }
        }
      }
      if (longest) marked.add(longest);
    }
    if (!marked.size) break;
    const requested = new Set<string>();
    for (let face = 0; face < faces.length; face += 3) for (let corner = 0; corner < 3; corner++) {
      const a = faces[face + corner], b = faces[face + (corner + 1) % 3];
      if (marked.has(seamEdge(a, b))) requested.add(key(a, b));
    }
    if (edges.size + requested.size > limit) break;
    changed = true;
    const next: number[] = [];
    // UV twins split together, but keep distinct midpoint UVs, normals and skin attributes.
    for (let face = 0; face < faces.length; face += 3) {
      const a = faces[face], b = faces[face + 1], c = faces[face + 2];
      const ab = requested.has(key(a, b)) ? middle(a, b) : undefined;
      const bc = requested.has(key(b, c)) ? middle(b, c) : undefined;
      const ca = requested.has(key(c, a)) ? middle(c, a) : undefined;
      if (ab !== undefined && bc !== undefined && ca !== undefined) next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      else if (ab !== undefined && bc !== undefined) next.push(a, ab, c, ab, bc, c, ab, b, bc);
      else if (ab !== undefined && ca !== undefined) next.push(a, ab, ca, ab, b, c, ab, c, ca);
      else if (bc !== undefined && ca !== undefined) next.push(a, b, ca, b, bc, ca, bc, c, ca);
      else if (ab !== undefined) next.push(a, ab, c, ab, b, c);
      else if (bc !== undefined) next.push(a, b, bc, a, bc, c);
      else if (ca !== undefined) next.push(a, b, ca, b, c, ca);
      else next.push(a, b, c);
    }
    faces = next;
  }
  if (!changed) return;
  const result = new BufferGeometry();
  result.name = source.name; result.userData = { ...source.userData };
  for (const [name, attribute] of attributes) {
    const ArrayType = attribute.array.constructor as new (values: ArrayLike<number>) => typeof attribute.array;
    result.setAttribute(name, new BufferAttribute(new ArrayType(arrays[name]), attribute.itemSize, attribute.normalized));
  }
  result.setIndex(faces);
  return result;
}

/** Lift a complete detail layer, preserving its thickness and sampling face interiors as well as vertices. */
function layerField(fabrics: readonly BufferGeometry[], layer: BufferGeometry, gap: number, limit: number,
  upper = 1.25, mask: Offset = () => 1): Offset | undefined {
  const cloth = fabrics.map(surface).filter((value): value is NonNullable<typeof value> => Boolean(value));
  if (!cloth.length) return;
  const count = 48, start = .65, spacing = .025, heightCount = Math.round((upper - start) / spacing) + 1;
  const values = new Float64Array(count * heightCount), ray = new Ray(), position = layer.getAttribute("position");
  function sample(x: number, y: number, z: number) {
    const radius = Math.hypot(x, z - centerZ);
    if (radius < .01 || y < start || y > upper || mask(x, y, z) <= 0) return;
    ray.origin.set(0, y, centerZ); ray.direction.set(x / radius, 0, (z - centerZ) / radius);
    const hits = cloth.flatMap(({ tree }) => tree.raycast(ray, DoubleSide, 0, .45));
    if (!hits.length) return;
    const relief = MathUtils.clamp(Math.max(...hits.map(hit => hit.distance)) + gap - radius, 0, limit);
    const angle = ((Math.atan2(x, z - centerZ) + 2 * Math.PI) % (2 * Math.PI)) * count / (2 * Math.PI);
    const column = Math.floor(angle), row = Math.floor((y - start) / spacing);
    // Bound all four interpolation corners; later smoothing only grows that envelope.
    for (const dy of [0, 1]) for (const da of [0, 1]) {
      const index = Math.min(heightCount - 1, row + dy) * count + (column + da) % count;
      values[index] = Math.max(values[index], relief);
    }
  }
  for (let vertex = 0; vertex < position.count; vertex++) sample(position.getX(vertex), position.getY(vertex), position.getZ(vertex));
  const index = layer.getIndex(), sampledEdges = new Set<string>();
  if (index) for (let face = 0; face < index.count; face += 3) {
    const vertices = [index.getX(face), index.getX(face + 1), index.getX(face + 2)];
    sample(vertices.reduce((sum, v) => sum + position.getX(v), 0) / 3,
      vertices.reduce((sum, v) => sum + position.getY(v), 0) / 3, vertices.reduce((sum, v) => sum + position.getZ(v), 0) / 3);
    for (let corner = 0; corner < 3; corner++) {
      const a = vertices[corner], b = vertices[(corner + 1) % 3], key = a < b ? `${a},${b}` : `${b},${a}`;
      if (sampledEdges.has(key)) continue;
      sampledEdges.add(key);
      sample((position.getX(a) + position.getX(b)) / 2, (position.getY(a) + position.getY(b)) / 2, (position.getZ(a) + position.getZ(b)) / 2);
    }
  }
  for (const { geometry } of cloth) geometry.dispose();
  for (let pass = 0; pass < 2; pass++) {
    const source = values.slice();
    for (let row = 0; row < heightCount; row++) for (let angle = 0; angle < count; angle++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let da = -1; da <= 1; da++)
        sum += source[MathUtils.clamp(row + dy, 0, heightCount - 1) * count + (angle + da + count) % count]
          * (dy === 0 ? 2 : 1) * (da === 0 ? 2 : 1);
      values[row * count + angle] = Math.max(values[row * count + angle], sum / 16);
    }
  }
  return (x, y, z) => {
    if (y < start || y > upper) return 0;
    const angle = ((Math.atan2(x, z - centerZ) + 2 * Math.PI) % (2 * Math.PI)) * count / (2 * Math.PI);
    const column = Math.floor(angle), along = angle - column;
    const height = (y - start) / spacing, row = Math.floor(height), up = height - row;
    const sample = (r: number) => MathUtils.lerp(values[r * count + column], values[r * count + (column + 1) % count], along);
    return MathUtils.lerp(sample(row), sample(Math.min(row + 1, heightCount - 1)), up) * mask(x, y, z);
  };
}

/** Fit the five native kaftans once per prepared actor; callers own and release the returned geometry. */
export function fitKaftanContour(meshes: readonly SkinnedMesh[], body: BufferGeometry, id: string): BufferGeometry[] {
  if (!/^medieval-kaftan-0[1-5]$/.test(id)) return [];
  const fabric = meshes.find(mesh => mesh.name.endsWith("_BODY_FABRIC"));
  if (!fabric) return [];
  const foundation = contourField(body, fabric.geometry);
  if (!foundation) return [];
  const field = id === "medieval-kaftan-01" ? fairHipField(body, fabric.geometry, foundation) : foundation;
  const owned: BufferGeometry[] = [], sources = new Map<SkinnedMesh, BufferGeometry>(), temporary: BufferGeometry[] = [];
  const point = new Vector3();
  for (const mesh of meshes) {
    if (!mesh.name.includes("_BODY_")) continue;
    const detail = mesh.name.endsWith("_BODY_BELT") || (id === "medieval-kaftan-01" && mesh.name.endsWith("_BODY_TRIM"));
    const refined = refineBends(mesh.geometry, field, detail, id === "medieval-kaftan-01"), source = refined ?? mesh.geometry;
    if (refined) temporary.push(refined);
    sources.set(mesh, source);
    const fitted = source.clone(), position = fitted.getAttribute("position");
    for (let vertex = 0; vertex < position.count; vertex++) {
      move(point.fromBufferAttribute(position, vertex), field);
      position.setXYZ(vertex, point.x, point.y, point.z);
    }
    mesh.geometry = fitted; owned.push(fitted);
  }
  const trim = meshes.find(mesh => mesh.name.endsWith("_BODY_TRIM"));
  const placket = id === "medieval-kaftan-01" && trim && layerField([fabric.geometry], trim.geometry, .001, .003, 1.40,
    (x, y, z) => MathUtils.smoothstep(z, .04, .08) * (1 - MathUtils.smoothstep(Math.abs(x), .07, .09))
      * MathUtils.smoothstep(y, .65, .72) * (1 - MathUtils.smoothstep(y, 1.31, 1.38)));
  if (placket) for (const mesh of meshes) {
    if (!sources.has(mesh) || !/_BODY_(?:TRIM|HARDWARE)$/.test(mesh.name)) continue;
    const position = mesh.geometry.getAttribute("position");
    for (let vertex = 0; vertex < position.count; vertex++) {
      move(point.fromBufferAttribute(position, vertex), placket);
      position.setXYZ(vertex, point.x, point.y, point.z);
    }
  }
  const belt = meshes.find(mesh => mesh.name.endsWith("_BODY_BELT"));
  // 04's coarse tier has a deeper hip fold between belt samples; retain another millimeter of ease.
  const beltGap = id === "medieval-kaftan-04" ? .0035 : .0025;
  const relief = belt && layerField(trim ? [fabric.geometry, trim.geometry] : [fabric.geometry], belt.geometry, beltGap, beltGap + .0095);
  if (relief) for (const mesh of meshes) {
    if (!sources.has(mesh) || !/_BODY_(?:BELT|HARDWARE)$/.test(mesh.name)) continue;
    const position = mesh.geometry.getAttribute("position");
    for (let vertex = 0; vertex < position.count; vertex++) {
      move(point.fromBufferAttribute(position, vertex), relief);
      position.setXYZ(vertex, point.x, point.y, point.z);
    }
  }
  if (id === "medieval-kaftan-02" && belt) {
    const position = belt.geometry.getAttribute("position");
    for (let vertex = 0; vertex < position.count; vertex++) {
      const y = position.getY(vertex), release = 1 - MathUtils.smoothstep(y, .82, 1.045);
      // The free tail lies on the right/front hip. Leave the tied waist and buckle fixed.
      position.setXYZ(vertex, position.getX(vertex) + .008 * release, y, position.getZ(vertex) + .006 * release);
    }
  }
  for (const [mesh, source] of sources) {
    rebuildClothNormals(source, mesh.geometry);
    mesh.geometry.getAttribute("position").needsUpdate = true;
    mesh.geometry.computeBoundingBox(); mesh.geometry.computeBoundingSphere();
  }
  for (const geometry of temporary) geometry.dispose();
  return owned;
}
