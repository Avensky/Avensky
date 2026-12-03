import { BufferAttribute, BufferGeometry, Quaternion, Vector3 } from "three";

type Fit = "jasmine-bow" | "elara-ends";
const retained = new WeakMap<BufferGeometry, Map<Fit, BufferGeometry>>();
const smooth = (lo: number, hi: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

function sharedCopy(source: BufferGeometry) {
  const copy = new BufferGeometry();
  copy.name = source.name;
  for (const [name, attribute] of Object.entries(source.attributes)) copy.setAttribute(name, attribute);
  copy.setIndex(source.index);
  for (const group of source.groups) copy.addGroup(group.start, group.count, group.materialIndex);
  copy.setDrawRange(source.drawRange.start, source.drawRange.count);
  return copy;
}

function settleEnds(source: BufferGeometry) {
  const position = source.getAttribute("position"), normal = source.getAttribute("normal");
  const groom = source.getAttribute("_avensky_groom");
  if (!(position instanceof BufferAttribute) || !(normal instanceof BufferAttribute) || !(groom instanceof BufferAttribute)
    || position.itemSize !== 3 || normal.itemSize !== 3 || groom.itemSize !== 3
    || normal.count !== position.count || groom.count !== position.count) return;
  const moved = position.clone(), normals = normal.clone();
  const down = new Vector3(0, -1, 0), step = new Vector3(), delta = new Vector3();
  const before = new Vector3(), after = new Vector3(), local = new Vector3(), turn = new Quaternion();
  let changed = false;
  for (let start = 0; start < position.count;) {
    const seed = groom.getY(start), piece = groom.getZ(start);
    let end = start + 1;
    while (end < position.count && groom.getY(end) === seed && groom.getZ(end) === piece) end++;
    const rings = (end - start) / 3;
    // Native strands have three vertices per ring. The scalp underlayer has
    // other topology and must keep its original coverage.
    if ((piece === 2 || piece === 3 || piece === 6) && Number.isInteger(rings) && rings >= 4 && rings <= 100) {
      const centers: Vector3[] = [], along: number[] = [];
      let valid = true;
      for (let ring = 0; ring < rings; ring++) {
        const i = start + 3 * ring, t = groom.getX(i);
        if (!Number.isFinite(t) || t < (along[ring - 1] ?? 0)
          || groom.getX(i + 1) !== t || groom.getX(i + 2) !== t) { valid = false; break; }
        centers.push(new Vector3(
          (position.getX(i) + position.getX(i + 1) + position.getX(i + 2)) / 3,
          (position.getY(i) + position.getY(i + 1) + position.getY(i + 2)) / 3,
          (position.getZ(i) + position.getZ(i + 1) + position.getZ(i + 2)) / 3,
        ));
        along.push(t);
      }
      const tip = centers[rings - 1];
      const last = Math.min(rings - 2, Math.max(0, along.findIndex(t => t >= .78)));
      if (valid && tip.y < 1.50) {
        step.subVectors(tip, centers[last]);
        const across = Math.hypot(step.x, step.z);
        // Leave already hanging locks and small authored curls alone. Only
        // unsupported outward ends receive the downward bend.
        if (across > .012 && -step.y < 1.3 * across) {
          const settled = [centers[0].clone()];
          for (let ring = 1; ring < rings; ring++) {
            step.subVectors(centers[ring], centers[ring - 1]);
            const length = step.length();
            const weight = .76 * smooth(.60, .98, along[ring]) * (1 - smooth(1.465, 1.51, centers[ring].y));
            if (length > .000001) step.divideScalar(length).lerp(down, weight).normalize().multiplyScalar(length);
            const center = settled[ring - 1].clone().add(step);
            delta.subVectors(center, centers[ring]);
            // Retain the shoulder span and chest clearance. Rear feathers have
            // more room to settle than the locks already resting on the chest.
            delta.x = Math.max(-.018, Math.min(.018, delta.x));
            const depthLimit = centers[ring].z > 0 ? .009 : .027;
            delta.z = Math.max(-depthLimit, Math.min(depthLimit, delta.z));
            delta.y = Math.max(-.045, Math.min(0, delta.y));
            center.copy(centers[ring]).add(delta);
            settled.push(center);
          }
          for (let ring = 0; ring < rings; ring++) {
            if (along[ring] <= .60 || centers[ring].distanceToSquared(settled[ring]) < 1e-14) continue;
            const previous = Math.max(0, ring - 1), next = Math.min(rings - 1, ring + 1);
            before.subVectors(centers[next], centers[previous]).normalize();
            after.subVectors(settled[next], settled[previous]).normalize();
            turn.setFromUnitVectors(before, after);
            for (let corner = 0; corner < 3; corner++) {
              const i = start + 3 * ring + corner;
              local.fromBufferAttribute(position, i).sub(centers[ring]).applyQuaternion(turn).add(settled[ring]);
              moved.setXYZ(i, local.x, local.y, local.z);
              local.fromBufferAttribute(normal, i).applyQuaternion(turn).normalize();
              normals.setXYZ(i, local.x, local.y, local.z);
            }
            changed = true;
          }
        }
      }
    }
    start = end;
  }
  if (!changed) return;
  const copy = sharedCopy(source);
  copy.setAttribute("position", moved);
  copy.setAttribute("normal", normals);
  return copy;
}

/** Source-bound corrections: shared by actors, released with the immutable GLB. */
export function settledHairGeometry(style: string, source: BufferGeometry, materialName: string) {
  const position = source.getAttribute("position");
  const fit: Fit | undefined = style === "Jasmine_01" && materialName === "BowAcc"
    && position?.count === 4897 && source.index?.count === 28719 ? "jasmine-bow"
    : style === "Elara_01" && materialName === "Wave strands"
      && position?.count === 164644 && source.index?.count === 931869 ? "elara-ends" : undefined;
  if (!fit || !(position instanceof BufferAttribute) || position.itemSize !== 3) return;
  const cached = retained.get(source)?.get(fit);
  if (cached) return cached;
  let copy: BufferGeometry | undefined;
  if (fit === "jasmine-bow") {
    copy = sharedCopy(source);
    const moved = position.clone();
    // Seat the ribbon above the tied locks while keeping it against the head.
    // A rigid move keeps its folds, knot, normals and head weights intact.
    for (let i = 0; i < moved.count; i++) moved.setXYZ(i, position.getX(i), position.getY(i) + .004, position.getZ(i) - .012);
    copy.setAttribute("position", moved);
  } else copy = settleEnds(source);
  if (!copy) return;
  copy.computeBoundingBox();
  copy.computeBoundingSphere();
  let variants = retained.get(source);
  if (!variants) {
    variants = new Map();
    retained.set(source, variants);
    const release = () => {
      source.removeEventListener("dispose", release);
      for (const geometry of retained.get(source)?.values() ?? []) geometry.dispose();
      retained.delete(source);
    };
    source.addEventListener("dispose", release);
  }
  variants.set(fit, copy);
  return copy;
}
