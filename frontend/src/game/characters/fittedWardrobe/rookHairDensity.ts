import { BufferAttribute, BufferGeometry, MathUtils, Vector3 } from "three";

// Bind-space measurements apply only to these Rook exports. Keep the original
// triangles first so the existing part, silhouette and texture stay intact.
const profiles = new Map([
  ["RCut_01", { count: 10680, sweep: 0 }],
  ["RCut_04", { count: 27064, sweep: -.006 }],
  ["RCut_10", { count: 22815, sweep: .007 }],
  ["natural", { count: 28535, sweep: -.005 }],
]);
const cache = new WeakMap<BufferGeometry, BufferGeometry>();
const origin = new Vector3(-.0016, 1.682, .053);

export function rookHairDensity(style: string, source: BufferGeometry): BufferGeometry {
  const profile = profiles.get(style);
  const { position, uv, skinIndex, skinWeight } = source.attributes;
  const index = source.index;
  if (!profile || !index || position?.count !== profile.count || position.itemSize !== 3 ||
      uv?.itemSize !== 2 || skinIndex?.itemSize !== 4 || skinWeight?.itemSize !== 4 ||
      source.groups.length || Object.keys(source.morphAttributes).length ||
      Object.values(source.attributes).some(a => a.count !== position.count)) return source;
  const cached = cache.get(source);
  if (cached) return cached;

  const natural = style === "natural";
  const point = new Vector3(), shift = new Vector3();
  const blend = new Float32Array(position.count);
  const radius = new Float32Array(position.count);
  const smooth = MathUtils.smoothstep;
  for (let i = 0; i < position.count; i++) {
    const { x, y, z } = point.fromBufferAttribute(position, i).sub(origin);
    const side = smooth(Math.abs(x), .044, .067) * smooth(y, -.013, .009)
      * (1 - smooth(z, .032, .073)) * smooth(z, -.089, -.066);
    blend[i] = Math.max(smooth(y, .025, .066), side);
    radius[i] = point.length();
  }

  // Reuse each selected vertex once, with its original skinning and UVs.
  const remap = new Int32Array(position.count).fill(-1);
  const originals: number[] = [], faces: number[] = [];
  const limit = natural ? .118 : .108;
  for (let t = 0; t < index.count; t += 3) {
    const a = index.getX(t), b = index.getX(t + 1), c = index.getX(t + 2);
    if (Math.max(blend[a], blend[b], blend[c]) <= .05 ||
        Math.min(radius[a], radius[b], radius[c]) >= limit) continue;
    for (const v of [a, b, c]) {
      if (remap[v] < 0) {
        remap[v] = position.count + originals.length;
        originals.push(v);
      }
      faces.push(remap[v]);
    }
  }
  if (!faces.length) return source;
  const result = new BufferGeometry();
  result.name = source.name;
  for (const [name, attr] of Object.entries(source.attributes)) {
    const size = attr.itemSize;
    const ArrayType = attr.array.constructor as typeof Float32Array;
    const copy = new BufferAttribute(new ArrayType((position.count + originals.length) * size), size, attr.normalized);
    for (let i = 0; i < copy.count; i++) {
      const from = i < position.count ? i : originals[i - position.count];
      for (let j = 0; j < size; j++) copy.setComponent(i, j, attr.getComponent(from, j));
    }
    result.setAttribute(name, copy);
  }
  // Offset along the local tangent, then recess the edge into existing hair.
  // This keeps the added strands off the face and avoids a second material.
  originals.forEach((from, i) => {
    point.fromBufferAttribute(position, from).sub(origin);
    shift.set(profile.sweep || .003 + point.z * .04, -.004 + point.z * .04, .0065);
    point.normalize();
    shift.addScaledVector(point, -shift.dot(point)).multiplyScalar(blend[from] * (natural ? 1 : 1.6));
    shift.addScaledVector(point, -.0008 - .003 * (1 - blend[from]));
    point.fromBufferAttribute(position, from).add(shift);
    result.attributes.position.setXYZ(position.count + i, point.x, point.y, point.z);
  });
  result.setIndex(Array.from(index.array).concat(faces));
  result.computeBoundingSphere();
  cache.set(source, result);
  const release = () => {
    source.removeEventListener("dispose", release);
    cache.delete(source);
    result.dispose();
  };
  source.addEventListener("dispose", release);
  return result;
}
