import { Vector3, type BufferGeometry } from "three";

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// The long triangles run from the beltline into the folded door returns.
// Area averaging alone gives each triangle a different highlight as the
// camera moves. Use the slope of one shallow crown on both exterior skins.
// Keep the original folds at the glass, sills and wheel openings.
function dressSteelNormals(geometry: BufferGeometry) {
  const { position, normal } = geometry.attributes;
  const source = new Vector3(), crown = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    if (Math.abs(x) < .78 || z <= -.75 || z >= 1.66 || y <= -.36 || y >= .13) continue;
    const side = Math.sign(x), height = y + .107;
    const dy = y + .36, dz = z - 1.271, r = Math.hypot(dy, dz);
    if (r <= .336) continue;
    // The latch plates and hinge returns sit behind the outer sheet.
    const depth = Math.abs(x) - (.893 - .021 * z * z - height * height);
    const panel = smooth(-.025, -.012, depth) * smooth(-.36, -.31, y) *
      (1 - smooth(.07, .13, y)) * smooth(-.75, -.61, z) * (1 - smooth(.89, 1.12, z));
    // Continue the reflection over the upper front shoulder. Roll it around
    // the arch in the same radial frame as the fitted ring, leaving the lip.
    const arch = smooth(.336, .347, r) * (1 - smooth(.066, .124, y)) *
      smooth(-.25, -.16, y) * smooth(.83, .93, z) * (1 - smooth(1.56, 1.66, z));
    if (!panel && !arch) continue;
    source.fromBufferAttribute(normal, i);
    const roll = arch * .24 * (1 - smooth(.345, .47, r)) / r;
    crown.set(side, 1.58 * height + roll * dy, .042 * z + roll * dz).normalize();
    const weight = Math.max(panel, arch) * smooth(.45, .76, source.dot(crown));
    if (!weight) continue;
    source.lerp(crown, weight).normalize();
    normal.setXYZ(i, source.x, source.y, source.z);
  }
  normal.needsUpdate = true;
}

/**
 * Dress the original steel skin, before either gullwing is extracted.
 * Coordinates are in the pinned full-detail export's local metres (+Z front).
 * Keep the actual index partition, sill, hardware, roof, rear quarters and
 * front opening/lip. This is a surface correction, not a new body or wheel fit.
 */
export function repairTimecarBodyPanels(geometry: BufferGeometry) {
  const p = geometry.attributes.position;
  if (!p || p.count !== 2019 || geometry.index?.count !== 8775 ||
      geometry.hasAttribute("uv") || p.itemSize !== 3) return false;
  // Door extraction depends on exact vertex anchors. Refuse another revision
  // even if its vertex and triangle counts happen to match.
  for (const [i, x, y, z] of [
    [0, .8410688, -.1462073, -.4511356],
    [797, -.1646067, .4734937, -.0602725],
    [685, .8778505, -.0135140, 1.2720149],
    [770, .8713322, -.0344656, 1.2512960],
    [1517, .8999661, -.0579779, -.0293107],
  ]) {
    if (Math.hypot(p.getX(i) - x, p.getY(i) - y, p.getZ(i) - z) > .0004) return false;
  }
  for (let i = 0; i < p.count; i++) {
    const originalX = p.getX(i), x = Math.abs(originalX), y = p.getY(i), z = p.getZ(i);
    // A sharp ridge (~20 mm section change) runs between the upper and lower
    // door sheets. Compress only the protruding metal into a gently crowned
    // section; keep some original depth so thin folded door edges don't collapse.
    // Taper before the rear arch, sill, glazing, and front opening.
    const d = y + .145;
    const target = .893 - .021 * z * z + .06 * d - 1.5 * d * d;
    const doorWeight = smooth(-.75, -.55, z) * (1 - smooth(.72, .99, z)) *
      smooth(-.145, -.113, y) * (1 - smooth(-.018, .034, y));
    const door = clamp(x - target, 0, .022) * .8 * doorWeight;

    // The original front opening is already close to circular. Retain its
    // lip (r <= .336) exactly, and blend the irregular upper outer shoulder
    // to a rounder ring, with a continuous radial falloff into the fender.
    const dy = y + .360, dz = z - 1.271, r = Math.hypot(dy, dz);
    const archWeight = smooth(.336, .344, r) * (1 - smooth(.405, .439, r)) *
      smooth(-.254, -.175, y) * smooth(.91, .99, z) * (1 - smooth(1.56, 1.65, z)) *
      smooth(.755, .815, x);
    const peak = .879 - .072 * dz - .12 * dz * dz;
    const shoulder = peak - .052 * smooth(.336, .405, r);
    const arch = clamp(shoulder - x, -.016, .016) * .72 * archWeight;
    const ring = smooth(.337, .344, r) * (1 - smooth(.357, .370, r)) * archWeight;
    const radial = (.350 - r) * .45 * ring;
    if (door || arch || radial) {
      p.setXYZ(i, originalX + Math.sign(originalX) * (arch - door),
        y + dy / Math.max(r, 1e-9) * radial, z + dz / Math.max(r, 1e-9) * radial);
    }
  }
  p.needsUpdate = true;
  geometry.computeVertexNormals();
  dressSteelNormals(geometry);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return true;
}
