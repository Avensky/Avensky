import { BufferAttribute, DynamicDrawUsage, Mesh, type Object3D } from "three";

export type SuspensionHub = { definition: { center: readonly number[]; steers: boolean }; pivot: Object3D };
type Span = [start: number, length: number];
type Fit = {
  name: string; vertices: number; indices?: number;
  axles: [halfTrack: number, height: number, z: number][];
  arm: Span; link: Span; collar: Span; margin: number;
  inset?: [positiveX: number, negativeX: number];
  leaf?: { seat: number; centerZ: number; aft: Span; forward: Span };
};
const unit = (x: number) => Math.min(1, Math.max(0, x));

export function bindTatraSuspension(root: Object3D, hubs: readonly SuspensionHub[]) {
  // The outer castings reach +955 and -945 mm. Seat them just inside the
  // unequal inner rim faces. Leave the differential and both tandems fixed.
  return bindPackedSuspension(root, hubs, {
    name: "Object_18", vertices: 5793, indices: 8565,
    axles: [[1.05364, .53676, 2.65966], [.91164, .568, -1.04867], [.9159, .568, -2.43601]],
    arm: [.375, .36], link: [2.26, .22], collar: [.555, .205],
    inset: [.027, .011], margin: .32,
  });
}

// Keep the source buffers immutable. Only the moving copy needs a pose,
// driven by the same sampled pivots as the wheels, independent of their spin.
export function bindPackedSuspension(root: Object3D, hubs: readonly SuspensionHub[], fit: Fit) {
  const member = root.getObjectByName(fit.name);
  if (!(member instanceof Mesh) || member.parent !== root || hubs.length !== fit.axles.length * 2) return;
  const source = member.geometry;
  const { position: p, normal: n } = source.attributes;
  if (p?.itemSize !== 3 || n?.itemSize !== 3 || p.count !== fit.vertices || n.count !== p.count ||
      (fit.indices !== undefined && source.index?.count !== fit.indices)) return;

  const slots = new Map<Object3D, number>();
  const centers: (readonly number[])[] = [];
  for (const { definition: { center, steers }, pivot } of hubs) {
    if (center.length !== 3 || !center.every(Number.isFinite)) return;
    const axle = fit.axles.findIndex(([x, y, z]) => Math.abs(Math.abs(center[0]) - x) < .001 &&
      Math.abs(center[1] - y) < .001 && Math.abs(center[2] - z) < .001);
    const i = 2 * axle + (center[0] > 0 ? 0 : 1);
    if (axle < 0 || steers !== (axle === 0) || centers[i] || slots.has(pivot)) return;
    centers[i] = center;
    slots.set(pivot, i);
  }

  const { arm, link, collar, inset, leaf } = fit;
  const travel = [0, 0, 0, 0], yaw = [0, 0];
  const geometry = member.geometry = source.clone();
  const pos = new BufferAttribute(new Float32Array(3 * p.count), 3).setUsage(DynamicDrawUsage);
  const norm = new BufferAttribute(new Float32Array(3 * p.count), 3).setUsage(DynamicDrawUsage);
  const moving: number[] = [];
  for (let i = 0; i < p.count; ++i) {
    const x = p.getX(i), z = p.getZ(i);
    pos.setXYZ(i, x, p.getY(i), z);
    norm.setXYZ(i, n.getX(i), n.getY(i), n.getZ(i));
    if (leaf || (z > link[0] && Math.abs(x) > arm[0])) moving.push(i);
  }
  geometry.setAttribute("position", pos);
  geometry.setAttribute("normal", norm);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.boundingBox!.expandByScalar(fit.margin);
  geometry.boundingSphere!.radius += fit.margin;

  function pose() {
    const rearMean = (travel[2] + travel[3]) / 2;
    const slope = leaf ? (travel[2] - travel[3]) / (2 * leaf.seat) : 0;
    for (const i of moving) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const ny = n.getY(i);
      let nx = n.getX(i), nz = n.getZ(i);
      if (leaf && z < 0) {
        // Tilt the axle between spring seats. Both leaf eyes stay fixed.
        const height = rearMean + Math.max(-leaf.seat, Math.min(leaf.seat, x)) * slope;
        const aft = z < leaf.centerZ;
        const [eye, span] = aft ? leaf.aft : leaf.forward;
        const weight = unit((aft ? z - eye : eye - z) / span);
        pos.setXYZ(i, x, y + height * weight, z);
        if (Math.abs(x) < leaf.seat) nx -= ny * weight * slope;
        if (weight > 0 && weight < 1) nz -= ny * height * (aft ? 1 : -1) / span;
      } else {
        const side = x > 0 ? 0 : 1;
        const sign = side === 0 ? 1 : -1;
        const outward = unit((Math.abs(x) - arm[0]) / arm[1]);
        const flex = unit((z - link[0]) / link[1]);
        const bend = unit((Math.abs(x) - collar[0]) / collar[1]);
        const angle = yaw[side] * bend;
        const c = Math.cos(angle), s = Math.sin(angle);
        const seat = inset?.[side] ?? 0;
        const u = x - centers[side][0] - sign * seat * outward, v = z - centers[side][2];
        pos.setXYZ(i, centers[side][0] + c * u + s * v, y + travel[side] * outward * flex,
          centers[side][2] + c * v - s * u);
        // Inverse transpose of the arm displacement, inset and spindle bend.
        const stretch = outward > 0 && outward < 1 ? 1 / arm[1] : 0;
        if (flex > 0 && flex < 1) nz -= ny * travel[side] * outward / link[1];
        const gradient = bend > 0 && bend < 1 ? sign * yaw[side] / collar[1] : 0;
        nx = (nx - ny * travel[side] * flex * sign * stretch + gradient * u * nz) /
          (1 - seat * stretch + gradient * v);
        const normalX = c * nx + s * nz;
        nz = c * nz - s * nx;
        nx = normalX;
      }
      const k = 1 / Math.max(1e-12, Math.sqrt(nx*nx + ny*ny + nz*nz));
      norm.setXYZ(i, nx * k, ny * k, nz * k);
    }
    pos.needsUpdate = norm.needsUpdate = true;
  }

  if (inset) pose();
  let dirty = false, disposed = false;
  return {
    sample(pivot: Object3D) {
      const i = slots.get(pivot);
      if (disposed || i === undefined || (i >= 2 && !leaf)) return;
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
