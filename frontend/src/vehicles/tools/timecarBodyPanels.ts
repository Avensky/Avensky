import type { BufferGeometry } from "three";

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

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
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return true;
}
