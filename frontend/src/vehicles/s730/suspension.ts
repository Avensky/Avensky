import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, type Object3D } from "three";

type Hub = {
  definition: { center: readonly number[]; steers: boolean };
  pivot: Object3D;
};

// Both wheel heights come from the solver. The beam tilts across the track,
// the stub axles steer around each socket and the brake drums never spin.
function suspensionPart(mesh: Mesh<BufferGeometry>, kind: "front" | "rear" | "links" | "shaft") {
  const source = mesh.geometry;
  const geometry = mesh.geometry = source.clone();
  const { position: p, normal: n } = geometry.attributes;
  const count = p.count;
  const pos = new BufferAttribute(new Float32Array(3 * count), 3).setUsage(DynamicDrawUsage);
  const norm = new BufferAttribute(new Float32Array(3 * count), 3).setUsage(DynamicDrawUsage);
  for (let i = 0; i < count; ++i) {
    pos.setXYZ(i, p.getX(i), p.getY(i), p.getZ(i));
    norm.setXYZ(i, n.getX(i), n.getY(i), n.getZ(i));
  }
  geometry.setAttribute("position", pos);
  geometry.setAttribute("normal", norm);
  // Enclose the full 30° spindle arc and 95 mm of rebound once.
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const margin = kind === "front" ? .28 : .11;
  geometry.boundingBox!.expandByScalar(margin);
  geometry.boundingSphere!.radius += margin;
  const front = kind === "front";
  const start = kind === "shaft" ? .675 : 1.83;
  const span = kind === "shaft" ? 1.09 : .21;
  const hinged = kind === "shaft" || kind === "links";
  // The rear beam meets the inner flanges, well inboard of the centres of
  // the dual tire pairs. Tilt about that span to keep each end seated.
  const hubX = front ? 1.03828 : .642;

  function pose(positive: number, negative: number, yawL = 0, yawR = 0) {
    const middle = (positive + negative) / 2;
    const slope = (positive - negative) / (2 * hubX);
    for (let i = 0; i < count; ++i) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const height = middle + Math.max(-hubX, Math.min(hubX, x)) * slope;
      // Blend off the drive shaft and spring-arm motion at the fixed hangers.
      const flex = hinged ? Math.min(1, Math.max(0, (-z - start) / span)) : 1;
      const ny = n.getY(i);
      let nx = n.getX(i) - (Math.abs(x) < hubX ? slope * flex * ny : 0);
      const nz = n.getZ(i) + (flex > 0 && flex < 1 ? height * ny / span : 0);
      let dx = x, dz = z, c = 1, s = 0;
      if (front && Math.abs(x) > .757) {
        // Bend just the 87 mm collars. Apply the inverse transpose of the
        // bend to preserve the smooth normals across the stationary beam.
        const side = x > 0 ? 1 : -1;
        const yaw = side > 0 ? yawL : yawR;
        const weight = Math.min(1, (Math.abs(x) - .757) / .087);
        const a = yaw * weight, u = x - side * hubX, v = z - 1.495016;
        c = Math.cos(a); s = Math.sin(a);
        dx += (c - 1) * u + s * v;
        dz += (c - 1) * v - s * u;
        const gradient = weight < 1 ? side * yaw / .087 : 0;
        nx = (nx + gradient * u * nz) / (1 + gradient * v);
      }
      const k = 1 / Math.max(1e-12, Math.sqrt(nx*nx + ny*ny + nz*nz));
      pos.setXYZ(i, dx, y + flex * height, dz);
      norm.setXYZ(i, k * (c * nx + s * nz), k * ny, k * (c * nz - s * nx));
    }
    pos.needsUpdate = norm.needsUpdate = true;
  }
  return { pose, dispose() { mesh.geometry = source; geometry.dispose(); } };
}

export function bindS730Suspension(root: Object3D, rolling: readonly Hub[]) {
  const parts = ["FrontAxle_black", "RearAxle_black", "Driveline_black", "RearLinks_black"]
    .map(name => root.getObjectByName(name));
  if (!parts.every((part): part is Mesh<BufferGeometry> => part instanceof Mesh && part.parent === root &&
    part.geometry.attributes.position?.itemSize === 3 && part.geometry.attributes.normal?.itemSize === 3 &&
    part.geometry.attributes.position.count === part.geometry.attributes.normal.count)) return;

  const index = new Map<Object3D, number>();
  const rest = [0, 0, 0, 0], travel = [0, 0, 0, 0], yaw = [0, 0];
  for (const { pivot, definition: { steers, center } } of rolling) {
    const slot = (steers ? 0 : 2) + (center[0] > 0 ? 0 : 1);
    if (rest[slot] || Math.abs(Math.abs(center[0]) - (steers ? 1.03828 : .908799)) > .001 ||
      Math.abs(center[1] - (steers ? .526908 : .521049)) > .001 ||
      Math.abs(center[2] - (steers ? 1.495016 : -2.195506)) > .001) return;
    rest[slot] = center[1];
    index.set(pivot, slot);
  }
  if (index.size !== 4) return;
  const front = suspensionPart(parts[0], "front"), rear = suspensionPart(parts[1], "rear");
  const shaft = suspensionPart(parts[2], "shaft"), links = suspensionPart(parts[3], "links");
  let frontDirty = false, rearDirty = false, disposed = false;

  return {
    sample(pivot: Object3D) {
      const i = index.get(pivot);
      if (disposed || i === undefined) return;
      const y = pivot.position.y - rest[i];
      const angle = pivot.rotation.y;
      if (!Number.isFinite(y) || !Number.isFinite(angle)) return;
      if (i < 2 && Math.abs(yaw[i] - angle) > 1e-5) {
        yaw[i] = angle;
        frontDirty = true;
      }
      if (Math.abs(travel[i] - y) > 1e-5) {
        travel[i] = y;
        if (i < 2) frontDirty = true;
        else rearDirty = true;
      }
    },
    update() {
      if (disposed) return;
      if (frontDirty) front.pose(travel[0], travel[1], yaw[0], yaw[1]);
      if (rearDirty) {
        rear.pose(travel[2], travel[3]);
        shaft.pose(travel[2], travel[3]);
        links.pose(travel[2], travel[3]);
      }
      frontDirty = rearDirty = false;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      front.dispose(); rear.dispose(); shaft.dispose(); links.dispose();
    }
  };
}
