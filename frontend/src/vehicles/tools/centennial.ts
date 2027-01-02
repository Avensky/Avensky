import { BufferAttribute, DynamicDrawUsage, Mesh, MeshStandardMaterial, type Object3D } from "three";

type Hub = { pivot: Object3D; definition: { center: readonly number[]; steers: boolean } };
const track = 1.9075, height = .475, travelLimit = .125;

function seated(part: Object3D, parent: Object3D) {
  return part.parent === parent && part.position.lengthSq() < 1e-10 &&
    Math.abs(part.quaternion.w) > 1 - 1e-6 &&
    part.scale.x === 1 && part.scale.y === 1 && part.scale.z === 1;
}

// Use the signed hub positions. Names on this export call positive X "Left".
function corner(x: number, z: number) {
  return (z > 0 ? 0 : 2) + Number(x < 0);
}

export function bindCentennialAxle(root: Object3D, hubs: readonly Hub[]) {
  const shell = root.getObjectByName("Centennial_CrewCab");
  const links = shell?.getObjectByName("CEN_Suspension");
  const axle = shell?.getObjectByName("CEN_Axle");
  if (!shell || shell.parent !== root || !(links instanceof Mesh) || !(axle instanceof Mesh) ||
      !seated(links, shell) || !seated(axle, shell) || axle.geometry.attributes.position?.count !== 144 ||
      axle.geometry.index?.count !== 582 || hubs.length !== 4) return;

  const slots = new Map<Object3D, number>(), rest: number[] = [];
  for (const { pivot, definition: { center, steers } } of hubs) {
    const [x, y, z] = center, i = corner(x, z);
    if (slots.has(pivot) || rest[i] !== undefined || steers !== (z > 0) ||
        !(Math.hypot(Math.abs(x) - track/2, y - height, Math.abs(z) - 1.81) < .001)) return;
    slots.set(pivot, i);
    rest[i] = y;
  }

  const source = links.geometry;
  const { position, normal } = source.attributes;
  const index = source.index;
  if (!(position instanceof BufferAttribute) || !(normal instanceof BufferAttribute) ||
      position.count !== 630 || normal.count !== 630 || index?.count !== 1986 ||
      position.itemSize !== 3 || normal.itemSize !== 3 || position.usage === DynamicDrawUsage) return;

  // The eight upper shock eyes stay on the chassis. The short front arms
  // run from the inboard mounts to the moving knuckles. Rear brackets,
  // lower shock eyes and the full-width tube belong to one rigid axle.
  const weight = new Float32Array(position.count);
  const counts = [0, 0, 0, 0], upper = [0, 0, 0, 0];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    if (!(Math.abs(x) < .75 && y > .36 && y < 1.39 && Math.abs(z) > 1.6 && Math.abs(z) < 2.17)) return;
    const slot = corner(x, z);
    counts[slot]++;
    if (y > 1) upper[slot]++;
    else weight[i] = z < 0 ? 1 : Math.max(0, Math.min(1, (Math.abs(x) - .26) / .135));
  }
  if (![190, 190, 122, 128].every((n, i) => counts[i] === n && upper[i] === 14)) return;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i+1), c = index.getX(i+2);
    if (Math.max(a,b,c) >= position.count || position.getZ(a) * position.getZ(b) < 0 ||
        position.getZ(a) * position.getZ(c) < 0) return;
  }

  const geometry = source.clone();
  const points = geometry.attributes.position as BufferAttribute;
  const normals = geometry.attributes.normal as BufferAttribute;
  points.setUsage(DynamicDrawUsage);
  normals.setUsage(DynamicDrawUsage);
  geometry.computeBoundingBox();
  geometry.boundingBox!.expandByScalar(.15);
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius += .15;
  links.geometry = geometry;

  const origin = axle.position.clone(), rotation = axle.quaternion.clone();
  const travel = new Float64Array(4);
  let dirty = false;
  return {
    sample(pivot: Object3D) {
      const slot = slots.get(pivot);
      if (slot === undefined || !Number.isFinite(pivot.position.y)) return;
      const offset = pivot.position.y - rest[slot];
      // Body-space conversion can leave a sub-micron residual at rest.
      const dy = Math.abs(offset) < 1e-7 ? 0 : Math.max(-travelLimit, Math.min(travelLimit, offset));
      if (Math.abs(dy - travel[slot]) < 1e-7) return;
      travel[slot] = dy;
      dirty = true;
    },
    update() {
      if (!dirty) return;
      dirty = false;
      // Roll about the midpoint of the two rear contacts at hub height.
      // Apply the very same transform to the separately drawn differential.
      const lift = (travel[2] + travel[3]) / 2;
      const angle = Math.atan2(travel[2] - travel[3], track);
      const s = Math.sin(angle), c = Math.cos(angle);
      const dx = height * s, dy = lift + height * (1 - c);
      axle.position.set(dx, dy, 0);
      axle.rotation.z = angle;
      for (let i = 0; i < points.count; i++) {
        if (!weight[i]) continue;
        const x = position.getX(i), y = position.getY(i);
        if (position.getZ(i) > 0) points.setY(i, y + weight[i] * travel[Number(x < 0)]);
        else points.setXY(i, c*x - s*y + dx, s*x + c*y + dy);
      }
      points.needsUpdate = true;
      // Recalculate bent faces only when a wheel moved. Restore authored
      // normals exactly when the truck settles back to its source pose.
      if (travel[0] || travel[1] || travel[2] || travel[3]) geometry.computeVertexNormals();
      else {
        normals.copyArray(normal.array);
        normals.needsUpdate = true;
      }
    },
    dispose() {
      if (!slots.size) return;
      slots.clear();
      dirty = false;
      axle.position.copy(origin);
      axle.quaternion.copy(rotation);
      if (links.geometry === geometry) links.geometry = source;
      geometry.dispose();
    },
  };
}

// prepareTrialSurfaces already gives this copy its own dark emitter.
// Use the four existing lenses, independently of the Summit 18 lightbar.
export function bindCentennialRoof(root: Object3D) {
  const shell = root.getObjectByName("Centennial_CrewCab");
  const rack = shell?.getObjectByName("CEN_ExpeditionRack");
  const basket = rack?.getObjectByName("CEN_RoofBasket");
  const lamps = rack?.getObjectByName("CEN_RoofLights");
  if (!shell || shell.parent !== root || !rack || !(basket instanceof Mesh) || !(lamps instanceof Mesh) ||
      lamps.geometry.attributes.position?.count !== 96 || lamps.geometry.index?.count !== 264) return;
  const material = lamps.material;
  if (!(material instanceof MeshStandardMaterial) || material.name !== "Roof spots" ||
      !material.emissiveMap || material.emissiveIntensity !== 0) return;
  let active = true;
  return {
    update(cluster: number) {
      if (!active) return;
      const on = (cluster & 8) && shell.parent === root && shell.visible && rack.visible &&
        basket.visible && lamps.visible && lamps.material === material &&
        basket.geometry.attributes.position?.count === 3025 && seated(rack, shell) &&
        seated(basket, rack) && seated(lamps, rack);
      material.emissiveIntensity = on ? 1.5 : 0;
    },
    dispose() {
      active = false;
      material.emissiveIntensity = 0;
    },
  };
}
