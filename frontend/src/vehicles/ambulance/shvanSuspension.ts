import { BufferAttribute, DynamicDrawUsage, Mesh, type Object3D } from "three";

type Hub = { definition: { center: readonly number[]; steers: boolean }; pivot: Object3D };
const unit = (x: number) => Math.min(1, Math.max(0, x));

// This van has both front control arms, rear leaf springs and all four
// backing plates in one mesh. Keep the material and one draw per chassis.
export function bindShvanSuspension(root: Object3D, hubs: readonly Hub[]) {
  const member = root.getObjectByName("Suspension");
  if (!(member instanceof Mesh) || member.parent !== root || hubs.length !== 4) return;
  const source = member.geometry;
  const { position: p, normal: n } = source.attributes;
  if (p?.itemSize !== 3 || n?.itemSize !== 3 || p.count !== 2317 || n.count !== p.count) return;
  const slots = new Map<Object3D, number>();
  const centers: (readonly number[])[] = [];
  const travel = [0, 0, 0, 0], yaw = [0, 0];
  for (const { definition: { center, steers }, pivot } of hubs) {
    const i = (steers ? 0 : 2) + (center[0] > 0 ? 0 : 1);
    if (centers[i] || !center.every(Number.isFinite) || Math.abs(Math.abs(center[0]) - .829) > .001 ||
        Math.abs(center[1] - .35) > .001 || Math.abs(center[2] - (steers ? 1.835791 : -1.299444)) > .001) return;
    centers[i] = center;
    slots.set(pivot, i);
  }
  if (slots.size !== 4) return;

  const geometry = member.geometry = source.clone();
  const pos = new BufferAttribute(new Float32Array(3 * p.count), 3).setUsage(DynamicDrawUsage);
  const norm = new BufferAttribute(new Float32Array(3 * p.count), 3).setUsage(DynamicDrawUsage);
  for (let i = 0; i < p.count; ++i) {
    pos.setXYZ(i, p.getX(i), p.getY(i), p.getZ(i));
    norm.setXYZ(i, n.getX(i), n.getY(i), n.getZ(i));
  }
  geometry.setAttribute("position", pos);
  geometry.setAttribute("normal", norm);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.boundingBox!.expandByScalar(.22);
  geometry.boundingSphere!.radius += .22;

  function pose() {
    const rearMean = (travel[2] + travel[3]) / 2;
    const slope = (travel[2] - travel[3]) / 1.24;
    for (let i = 0; i < p.count; ++i) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const ny = n.getY(i);
      let nx = n.getX(i), nz = n.getZ(i);
      if (z < 0) {
        // Tilt the axle between the spring seats. The hangers at either
        // end of each leaf stay fixed as the axle crosses a split bump.
        const height = rearMean + Math.max(-.62, Math.min(.62, x)) * slope;
        const aft = z < -1.30;
        const span = aft ? .48 : .34;
        const weight = unit((aft ? z + 1.90 : -.837 - z) / span);
        pos.setXYZ(i, x, y + height * weight, z);
        if (Math.abs(x) < .62) nx -= ny * weight * slope;
        if (weight > 0 && weight < 1) nz -= ny * height * (aft ? 1 : -1) / span;
      } else {
        // The inboard control-arm pivots and the cross link remain on
        // the frame. Outboard collars steer with the hub but never spin.
        const side = x > 0 ? 0 : 1;
        const sign = side === 0 ? 1 : -1;
        const outward = unit((Math.abs(x) - .20) / .42);
        const link = unit((z - 1.58) / .13);
        const bend = unit((Math.abs(x) - .44) / .18);
        const angle = yaw[side] * bend;
        const c = Math.cos(angle), s = Math.sin(angle);
        const u = x - centers[side][0], v = z - centers[side][2];
        pos.setXYZ(i, x + (c - 1) * u + s * v, y + travel[side] * outward * link, z + (c - 1) * v - s * u);
        // Inverse transpose of the vertical displacement and spindle bend.
        if (outward > 0 && outward < 1) nx -= ny * travel[side] * link * sign / .42;
        if (link > 0 && link < 1) nz -= ny * travel[side] * outward / .13;
        if (bend > 0 && bend < 1) {
          const gradient = sign * yaw[side] / .18;
          nx = (nx + gradient * u * nz) / (1 + gradient * v);
        }
        const normalX = c * nx + s * nz;
        nz = c * nz - s * nx;
        nx = normalX;
      }
      const k = 1 / Math.max(1e-12, Math.sqrt(nx*nx + ny*ny + nz*nz));
      norm.setXYZ(i, nx * k, ny * k, nz * k);
    }
    pos.needsUpdate = norm.needsUpdate = true;
  }

  let dirty = false, disposed = false;
  return {
    sample(pivot: Object3D) {
      const i = slots.get(pivot);
      if (disposed || i === undefined) return;
      const y = pivot.position.y - centers[i][1], angle = pivot.rotation.y;
      if (!Number.isFinite(y) || !Number.isFinite(angle)) return;
      if (Math.abs(travel[i] - y) > 1e-5) { travel[i] = y; dirty = true; }
      if (i < 2 && Math.abs(yaw[i] - angle) > 1e-5) { yaw[i] = angle; dirty = true; }
    },
    update() {
      if (!disposed && dirty) pose();
      dirty = false;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      member.geometry = source;
      geometry.dispose();
    }
  };
}
