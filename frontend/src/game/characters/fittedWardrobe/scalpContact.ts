import { BufferGeometry, DoubleSide, MathUtils, Ray, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";

// Bind-space origins inside the two crania, in metres. +Z faces forward.
// The radius in each direction comes from the actor's own skin triangles.
const rook = new Vector3(-.0016, 1.682, .053);
const vesper = new Vector3(0, 1.575, .016);

function sampleScalp(head: BufferGeometry, origin: Vector3) {
  // An independent index lets the BVH reorder triangles without touching the actor.
  const surface = new BufferGeometry();
  surface.setAttribute("position", head.getAttribute("position"));
  surface.setIndex(head.index!.clone());
  const tree = new MeshBVH(surface);
  const ray = new Ray(origin);
  const steps = 64, angle = Math.PI / steps;
  const radii = new Float32Array((steps + 1) * steps * 2);
  // Sample each occupied direction once across all cuts. The ~4 mm spacing
  // also smooths tiny skin facets without replacing the head with an ellipsoid.
  function radius(u: number, v: number) {
    const i = v * steps * 2 + u % (steps * 2);
    if (!radii[i]) {
      ray.direction.setFromSphericalCoords(1, v * angle, u * angle);
      const distance = tree.raycastFirst(ray, DoubleSide)?.distance ?? 0;
      radii[i] = distance > .05 && distance < .125 ? distance : -1;
    }
    return radii[i];
  }
  return (p: Vector3) => {
    const u = Math.atan2(p.x, p.z) / angle + steps * 2;
    const v = Math.acos(MathUtils.clamp(p.y, -1, 1)) / angle;
    const x = Math.floor(u), y = Math.min(steps - 1, Math.floor(v));
    const a = radius(x, y), b = radius(x + 1, y), c = radius(x, y + 1), d = radius(x + 1, y + 1);
    if (Math.min(a, b, c, d) < 0) return 0;
    return MathUtils.lerp(MathUtils.lerp(a, b, u - x), MathUtils.lerp(c, d, u - x), v - y);
  };
}

const surfaces = new WeakMap<BufferGeometry, ReturnType<typeof sampleScalp>>();
const retained = new WeakMap<BufferGeometry, WeakMap<BufferGeometry, Map<string, BufferGeometry>>>();

/** Fit only the root band once at bind time. Keep the hair's authored shading,
 * UVs, indices and skin weights, including all independently moving lengths. */
export function scalpContactGeometry(style: string, source: BufferGeometry, material: string, head?: BufferGeometry) {
  if (!/^[RV]Cut_\d{2}$/.test(style) || !head?.index || !head.getAttribute("position")) return;
  const position = source.getAttribute("position");
  if (!position || position.itemSize !== 3) return;
  const key = style + "/" + material;
  const cached = retained.get(source)?.get(head)?.get(key);
  if (cached) return cached;

  const origin = style.startsWith("RCut_") ? rook : vesper;
  let sample = surfaces.get(head);
  if (!sample) {
    sample = sampleScalp(head, origin);
    surfaces.set(head, sample);
  }
  const backing = /under[ _]strands/i.test(material);
  const inner = /inner[ _]crown/i.test(material);
  const tied = /Cut_(02|03|13)$/.test(style);
  const clearance = backing ? .0008 : inner ? .00135 : tied ? .0023 : .0018;
  const compression = backing ? .05 : tied ? .42 : .65;
  const p = new Vector3(), moved = position.clone();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).sub(origin);
    // Stay above the ears and brows, extending lower only at the rear hairline.
    const lower = .003 - .049 * MathUtils.smoothstep(-p.z, .025, .069);
    const region = MathUtils.smoothstep(p.y, lower - .006, lower + .009);
    const r = p.length();
    if (!region || r < .04 || r > .145) continue;
    p.divideScalar(r);
    const skin = sample(p);
    if (!skin) continue;
    const gap = r - skin;
    // Leave deeply hidden card ends, bangs, spikes and the knot alone.
    const near = MathUtils.smoothstep(gap, -.026, -.012)
      * (1 - MathUtils.smoothstep(gap, .006, tied ? .019 : .014));
    if (!near) continue;
    // Seat the existing backing against skin. Allow a little extra clearance
    // for the chords of the longer triangles in the three swept-back styles.
    // Preserve depth order where cards overlap so the roots don't fight for
    // the same pixels. Keep the backing just outside the skin even at the rim.
    const target = clearance + (gap - clearance) * (gap < clearance ? (backing || inner ? .015 : .04) : compression);
    const shift = Math.min(.016, target - gap) * region * near;
    p.multiplyScalar(r + shift).add(origin);
    moved.setXYZ(i, p.x, p.y, p.z);
  }

  const copy = new BufferGeometry();
  copy.name = source.name;
  for (const [name, attr] of Object.entries(source.attributes)) copy.setAttribute(name, attr);
  copy.setAttribute("position", moved);
  copy.setIndex(source.index);
  for (const group of source.groups) copy.addGroup(group.start, group.count, group.materialIndex);
  copy.setDrawRange(source.drawRange.start, source.drawRange.count);
  copy.computeBoundingBox();
  copy.computeBoundingSphere();

  let heads = retained.get(source);
  if (!heads) retained.set(source, heads = new WeakMap());
  const variants = heads.get(head) ?? new Map<string, BufferGeometry>();
  if (!heads.has(head)) {
    heads.set(head, variants);
    const release = () => {
      source.removeEventListener("dispose", release);
      head.removeEventListener("dispose", release);
      heads.delete(head);
      for (const geometry of variants.values()) geometry.dispose();
    };
    source.addEventListener("dispose", release);
    head.addEventListener("dispose", release);
  }
  variants.set(key, copy);
  return copy;
}
