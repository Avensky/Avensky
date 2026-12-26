import { BufferAttribute, BufferGeometry, MathUtils, Vector3 } from "three";

// Bind-space measurements apply only to these Rook exports. Work only on
// copies so other actors can safely share the original mesh.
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
  // Pull the long, lateral tips inward without shortening the center fringe.
  if (style === "RCut_04") {
    const output = result.attributes.position;
    for (let i = 0; i < output.count; i++) {
      const { x, y, z } = point.fromBufferAttribute(output, i).sub(origin);
      if (y >= .03) continue;
      const tip = smooth(result.attributes.uv.getY(i), .28, .96);
      const rear = smooth(-z, .012, .041) * (1 - smooth(y, -.012, .03));
      const radius = Math.max(.001, Math.hypot(x, z));
      const limit = .095 - .018 * smooth(-y, .01, .082);
      const shift = rear * Math.max(radius - limit, 0) * (.70 + .26 * tip);
      const side = smooth(Math.abs(x), .058, .079) * smooth(-z, .009, .036) * (1 - smooth(y, -.006, .018));
      const front = smooth(z, .019, .042) * (1 - smooth(y, -.021, .012));
      point.x -= shift * x / radius + Math.sign(x) * Math.max(Math.abs(x) - .061, 0) * (.84 * side + .91 * front);
      point.z -= shift * z / radius;
      point.y -= tip * (shift * .55 + .012 * side + .30 * front * Math.max(Math.abs(x) - .064, 0));
      point.add(origin);
      output.setXYZ(i, point.x, point.y, point.z);
    }
  }
  // Move both strand layers together.
  if (natural || style === "RCut_01") {
    const output = result.attributes.position;
    for (let i = 0; i < output.count; i++) {
      const { x, y, z } = point.fromBufferAttribute(output, i).sub(origin);
      const fringe = smooth(z, .058, .09) * (1 - smooth(Math.abs(x), .034, .067))
        * (1 - smooth(y, .012, .062));
      if (natural) {
        // Narrow the top of the part, then open it gradually toward the brows.
        const part = smooth(z, .065, .085) * smooth(y, -.01, .034) * (1 - smooth(y, .045, .071));
        if (!fringe && !part) continue;
        // Sweep the central lock off the nose. Stagger the tips by depth.
        const across = (x - .024) / .019;
        point.x -= .017 * fringe + .011 * part * Math.exp(-across * across);
        point.y += fringe * (.014 + .007 * Math.cos(73 * x) + .003 * Math.sin(110 * x)
          + .004 * Math.sin(320 * z));
      } else {
        const crown = smooth(y, .043, .081) * (1 - smooth(Math.abs(z), .043, .086));
        // Clear the opaque backing where it breaks through the outer cards.
        const lift = .015 * smooth(y, .006, .061) * (1 - smooth(z, .064, .096));
        if (!crown && !fringe && !lift) continue;
        // Curve the rows along the scalp, with up to 0.8 mm of clearance.
        const angle = crown * (.05 * Math.sin(54 * x + 12 * z) + .018 * Math.sin(105 * x - 13 * z));
        const c = Math.cos(angle), s = Math.sin(angle);
        point.x += fringe * .004 * Math.tanh(105 * x);
        point.y = y * c - z * s + crown * .0008 + fringe * .008;
        point.z = z * c + y * s;
        point.multiplyScalar(1 + lift);
      }
      point.add(origin);
      output.setXYZ(i, point.x, point.y, point.z);
    }
  }
  // These short locks were partly weighted to spine_05. During deep head
  // turns that pulls them across the ear. Keep the low nape blend intact.
  if (style === "RCut_01" || style === "RCut_04") {
    const { position: output, skinIndex: joints, skinWeight: weights } = result.attributes;
    for (let i = 0; i < output.count; i++) {
      if (joints.getX(i) !== 8 || joints.getY(i) !== 5 || weights.getZ(i) || weights.getW(i)) continue;
      const { y, z } = point.fromBufferAttribute(output, i).sub(origin);
      const followHead = smooth(y, -.085, -.052) * smooth(z, -.063, -.039);
      if (followHead > 0) {
        const spine = weights.getY(i) * (1 - followHead);
        weights.setXY(i, 1 - spine, spine);
      }
    }
  }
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
