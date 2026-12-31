import { BufferAttribute, BufferGeometry, Mesh, type Group } from "three";

// The traffic GLBs are ground-aligned and have no separate door nodes.
// Each row identifies the paint, glass and trim draws of one complete tier
// by vertex count, index count and first vertex Z. Fail closed on a new bake.
const tiers = [
  [[9419,27852,.42790], [2001,8289,-.84324], [126725,258045,-1.72030]],
  [[1554,7923,.27914], [519,2370,-.78373], [15741,57507,-1.69956]],
  [[456,1779,.34293], [221,771,-.86400], [5334,19266,-1.70270]],
  [[78,435,-.518], [30,87,1.411], [614,2463,-2.597]], // bundled traffic seed
] as const;
const slots = ["paint", "glass", "trim"];
const variants = new WeakMap<Group, Group>();

export function usesSierraCab(model?: string | null, roofStyle?: string) {
  return model === "sierra" && roofStyle === "single-cab";
}

// Replace positions only. All four measured tiers retain their original
// bounds, indices, normals and vertex colours, even for interleaved GLBs.
function shorten(base: BufferGeometry, trim: boolean) {
  const pos = base.attributes.position;
  const interleaved = "data" in pos;
  const stride = interleaved ? pos.data.stride : 3;
  const xyz = new Float32Array(pos.count * 3), source = pos.array;
  for (let i = 0, j = interleaved ? pos.offset : 0; i < xyz.length; i += 3, j += stride) {
    const x = source[j], y = source[j+1], z = source[j+2];
    xyz[i] = x;
    xyz[i+1] = y;
    xyz[i+2] = z;
    if (z <= -1.18 || z >= .245) continue;
    // Keep the axles, arches, front doors and nose fixed. Slide the rear
    // window and bed bulkhead together, taking up the rear door span.
    xyz[i+2] = z + .84 * Math.min(1, (z + 1.18) / .245, (.245 - z) / .91);
    if (trim && z > -.72 && z < -.42 && Math.abs(x) > .98 && y > 1.19 && y < 1.26) {
      // The two closest tiers retain loose rear door pulls. Tuck their
      // islands behind the metal without changing any trim index offsets.
      xyz[i] = Math.sign(x) * .92;
    }
  }
  const geometry = new BufferGeometry();
  geometry.attributes = { ...base.attributes, position: new BufferAttribute(xyz, 3) };
  geometry.setIndex(base.index);
  geometry.boundingBox = base.boundingBox?.clone() ?? null;
  geometry.boundingSphere = base.boundingSphere?.clone() ?? null;
  return geometry;
}

// One reusable exterior per decoded tier, independent of paint and instance
// count. The stock geometry and its layout bounds remain available throughout.
export function sierraFleetCab(source: Group) {
  const previous = variants.get(source);
  if (previous) return previous;
  if (source.children.length !== slots.length || !tiers.some(row => row.every(([vertices, count, z], i) => {
    const mesh = source.children[i];
    if (!(mesh instanceof Mesh) || mesh.name !== slots[i]) return false;
    const g = mesh.geometry, p = g.attributes.position;
    return !g.groups.length && !g.drawRange.start && g.drawRange.count >= count &&
      p?.count === vertices && p.itemSize === 3 && !p.normalized && p.array instanceof Float32Array &&
      g.index?.count === count && Math.abs(p.getZ(0) - z) < .0001;
  }))) return source;

  const cab = source.clone(true);
  for (const mesh of cab.children) {
    if (mesh instanceof Mesh) mesh.geometry = shorten(mesh.geometry, mesh.name === "trim");
  }
  variants.set(source, cab);
  return cab;
}
