import { BufferAttribute, DynamicDrawUsage, Mesh, MeshStandardMaterial, type Object3D } from "three";
import { crewFits } from "../cosmetics/crewPatrolFit.ts";
import { coloradoPatrolId } from "../cosmetics/pickupPatrol.ts";

type Hub = { definition: { center: readonly number[]; steers: boolean }; pivot: Object3D };
const fit = crewFits.get(coloradoPatrolId)!;

function seated(node: Object3D, parent: Object3D, y = 0, z = 0) {
  return node.parent === parent && Math.abs(node.position.x) < 1e-5 &&
    Math.abs(node.position.y - y) < 1e-5 && Math.abs(node.position.z - z) < 1e-5 &&
    Math.abs(node.quaternion.w) > 1 - 1e-6 &&
    node.scale.x === 1 && node.scale.y === 1 && node.scale.z === 1;
}

// The source names its positive-X wheels "Left". Match in chassis space,
// independently of wheel ordering, steering and the tire's spin angle.
function corner(x: number, z: number) {
  return (z > 0 ? 0 : 2) + (x < 0 ? 1 : 0);
}

export function bindColoradoSuspension(root: Object3D, hubs: readonly Hub[]) {
  const shell = root.getObjectByName(fit.shell);
  const links = shell?.getObjectByName("Colorado_Suspension");
  if (!shell || shell.parent !== root || !(links instanceof Mesh) || !seated(links, shell) ||
      links.material.name !== "Z71_Equipment" || hubs.length !== 4) return;

  const slots = new Map<Object3D, number>();
  const rest: number[] = [];
  for (const { definition: { center, steers }, pivot } of hubs) {
    const [x, y, z] = center, slot = corner(x, z);
    if (rest[slot] !== undefined || slots.has(pivot) || steers !== (z > 0) ||
        !(Math.hypot(Math.abs(x) - (steers ? .822 : .838), y - .449, z - (steers ? 1.7745 : -1.7855)) < .001)) return;
    rest[slot] = y;
    slots.set(pivot, slot);
  }

  const source = links.geometry;
  const { position, normal } = source.attributes;
  const index = source.index;
  if (!(position instanceof BufferAttribute) || !(normal instanceof BufferAttribute) ||
      position.itemSize !== 3 || normal.itemSize !== 3 || position.count !== 136 || normal.count !== 136 ||
      !(position.array instanceof Float32Array) || !(normal.array instanceof Float32Array) ||
      index?.count !== 336 || position.usage === DynamicDrawUsage) return;

  // Each corner has two independent tubes. Front mounts lean toward the cab.
  // Reject a changed export before attaching a private, dynamic buffer.
  const tube = new Uint8Array(position.count), rings = new Uint8Array(16);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const front = z > 0, lower = y < .85;
    if (!(Math.abs(Math.abs(x) - (front ? .4 : .546)) < .04 &&
          Math.abs(z - (front ? 1.73 : -1.794)) < (front ? .13 : .11) &&
          Math.abs(y - (lower ? .594 : front ? 1.134 : 1.113)) < .006)) return;
    const split = front ? (lower ? 1.749 : 1.704) : -1.794;
    tube[i] = 2 * corner(x, z) + Number(z > split);
    rings[2 * tube[i] + Number(lower)]++;
  }
  if (!rings.every((n, i) => n === (i >= 8 && i % 2 ? 13 : 7))) return;
  for (let i = 0; i < index.count; i += 3) {
    const link = tube[index.getX(i)];
    if (link === undefined || tube[index.getX(i + 1)] !== link || tube[index.getX(i + 2)] !== link) return;
  }

  const geometry = source.clone();
  const points = geometry.attributes.position as BufferAttribute;
  const normals = geometry.attributes.normal as BufferAttribute;
  points.setUsage(DynamicDrawUsage);
  normals.setUsage(DynamicDrawUsage);
  // Keep the whole travel range inside the culling volume, even on first draw at full bump.
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius += .125;
  geometry.computeBoundingBox();
  geometry.boundingBox!.min.y -= .125;
  links.geometry = geometry;

  const travel = new Float64Array(4);
  let dirty = 0;
  return {
    sample(pivot: Object3D) {
      const slot = slots.get(pivot);
      if (slot === undefined || !Number.isFinite(pivot.position.y)) return;
      const offset = Math.max(-.125, Math.min(.125, pivot.position.y - rest[slot]));
      if (Math.abs(offset - travel[slot]) > 1e-7) {
        travel[slot] = offset;
        dirty |= 1 << slot;
      }
    },
    update() {
      if (!dirty) return;
      for (let i = 0; i < points.count; i++) {
        const slot = tube[i] >> 1;
        if (!(dirty & (1 << slot))) continue;
        const dy = travel[slot];
        if (position.getY(i) < .85) points.setY(i, position.getY(i) + dy);
        // Inverse transpose of the change in front tube length. The rear
        // tubes are vertical, so their side and end normals stay unchanged.
        if (slot >= 2) continue;
        const x = normal.getX(i), y = normal.getY(i) * (.54 / (.54 - dy)), z = normal.getZ(i);
        const length = dy ? Math.hypot(x, y, z) : 1;
        normals.setXYZ(i, x / length, y / length, z / length);
      }
      points.needsUpdate = true;
      if (dirty & 3) normals.needsUpdate = true;
      dirty = 0;
    },
    dispose() {
      slots.clear();
      dirty = 0;
      if (links.geometry === geometry) links.geometry = source;
      geometry.dispose();
    },
  };
}

// prepareTrialSurfaces owns these per-vehicle materials and leaves them dark.
// Use the original textured lenses. The road beam and patrol bar have their own controls.
export function bindColoradoSpots(root: Object3D) {
  const shell = root.getObjectByName(fit.shell);
  if (!shell || shell.parent !== root) return;
  const banks: ((on: boolean) => void)[] = [];
  for (const [socket, name, count] of [
    [fit.rack, "Auxiliary_roofSpots", 6],
    [fit.bumper, "Auxiliary_brushSpots", 4],
  ] as const) {
    if (!socket) continue;
    const mount = shell.getObjectByName(socket.group);
    const support = mount?.getObjectByName(socket.mesh);
    const lens = mount?.getObjectByName(socket.mesh + "_Optics");
    if (!mount || !(support instanceof Mesh) || !(lens instanceof Mesh) ||
        support.geometry.attributes.position?.count !== socket.vertices ||
        lens.geometry.attributes.position?.count !== count * 17 || lens.geometry.index?.count !== count * 48) continue;
    const material = lens.material;
    if (!(material instanceof MeshStandardMaterial) || material.name !== name ||
        !material.emissiveMap || material.emissiveIntensity !== 0) continue;
    banks.push(on => {
      const lit = on && shell.parent === root && shell.visible && mount.visible && support.visible && lens.visible &&
        lens.material === material && seated(mount, shell, socket.y, socket.z) &&
        seated(support, mount) && seated(lens, mount);
      material.emissiveIntensity = lit ? 3.5 : 0;
    });
  }
  if (!banks.length) return;
  return {
    update(cluster: number) {
      for (const power of banks) power(Boolean(cluster & 8));
    },
    dispose() {
      for (const power of banks) power(false);
      banks.length = 0;
    },
  };
}
