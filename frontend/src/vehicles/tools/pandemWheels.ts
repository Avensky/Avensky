import { Group, Matrix4, Mesh, Vector3, type Object3D } from "three";
import { registerWheelHub } from "./wheelAxis.ts";

export const pandemId = "review-trueno-ae86-pandem-v1";

// The white widebody carries a full 277 mm donor tire with 3°/2° of
// camber baked into the assembly. Its outside edges pass through both
// arch lips. Use the actual axle frame for every part, including the ten
// small disc inserts that the general circular-mesh test cannot identify.
const layouts = new Map([
  ["material_0", new Set(["256/732", "251/732", "243/744", "240/744"])],
  ["material_1", new Set(["903/4068", "111/270", "16/45", "26/72"])],
  ["material_2", new Set(["56983/150765"])],
]);

function fittings(root: Object3D) {
  root.updateWorldMatrix(true, true);
  const local = root.matrixWorld.clone().invert();
  const corners = [true, false].flatMap(front => [-1, 1].map(side => ({
    front, side, parts: [] as { mesh: Mesh; frame: Matrix4; slot: string; count: number }[],
  })));
  root.traverse(mesh => {
    if (!(mesh instanceof Mesh) || mesh.children.length || Array.isArray(mesh.material)) return;
    const slot = mesh.material.userData.avenlab?.id;
    const count = mesh.geometry.attributes.position?.count;
    if (!layouts.get(slot)?.has(count + "/" + mesh.geometry.index?.count)) return;
    const frame = local.clone().multiply(mesh.matrixWorld);
    const p = new Vector3().setFromMatrixPosition(frame);
    const corner = corners.find(({ front, side }) => Math.abs(p.x - side * (front ? .78 : .83)) < .13 &&
      Math.abs(p.z - (front ? 1.262 : -1.263)) < .04 && Math.abs(p.y - .324) < .03);
    corner?.parts.push({ mesh, frame, slot, count });
  });
  const result = [];
  for (const { front, side, parts } of corners) {
    const tire = parts.find(p => p.count === 903);
    if (parts.length !== 15 || !tire || !parts.some(p => p.slot === "material_0") ||
        !parts.some(p => p.count === 111) || !parts.some(p => p.count === 16) ||
        !parts.some(p => p.slot === "material_2") || parts.filter(p => p.count === 26).length !== 10) return;
    const g = tire.mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const center = g.boundingBox!.getCenter(new Vector3()).applyMatrix4(tire.frame);
    const axis = new Vector3().setFromMatrixColumn(tire.frame, 0).normalize().multiplyScalar(side);
    if (axis.x < .99) return;
    // Correct the axle before spinning so the rim doesn't wobble at speed.
    const upright = new Matrix4().makeRotationZ(-Math.atan2(axis.y, axis.x));
    const radius = .277;
    // The inside tire reaches 0.643 rad at full lock. Allow for the inner
    // wheelhouse as well as the outer 864 mm flare when setting the offset.
    const fit = new Matrix4().makeScale((front ? .182 : .214) / .2772, radius / .3212, radius / .3212)
      .multiply(upright).multiply(new Matrix4().makeTranslation(-center.x, -center.y, -center.z));
    const target = new Vector3(side * (front ? .770 : .785), radius, front ? 1.215 : -1.223);
    result.push({ parts, fit, target, front, side });
  }
  return result;
}

// World models are disposable hierarchy clones. Calipers steer without
// rolling, while the disc, fasteners, wheel and tire spin about one axis.
export function pandemWheels(root: Object3D, steering: Group) {
  return fittings(root)?.map(({ parts, fit, target, front, side }) => {
    const pivot = new Group(), spin = new Group();
    pivot.position.copy(target);
    registerWheelHub(pivot);
    steering.add(pivot);
    pivot.add(spin);
    for (const { mesh, frame, slot } of parts) {
      mesh.matrixAutoUpdate = false;
      mesh.matrix.multiplyMatrices(fit, frame);
      (slot === "material_0" ? pivot : spin).add(mesh);
    }
    const definition = { name: front ? "front" : "rear", left: side < 0, steers: front, center: target.toArray() };
    return { definition, pivot, spin };
  });
}

// A parked inspection keeps the original hierarchy for paint and picking.
export function fitParkedPandem(root: Object3D) {
  const hubs = fittings(root);
  if (!hubs) return;
  const restore: Array<() => void> = [];
  for (const { parts, fit, target } of hubs) {
    fit.setPosition(new Vector3().setFromMatrixPosition(fit).add(target));
    for (const { mesh, frame } of parts) {
      const original = mesh.matrix.clone(), auto = mesh.matrixAutoUpdate;
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(mesh.parent!.matrixWorld).invert().multiply(root.matrixWorld).multiply(fit).multiply(frame);
      mesh.matrixWorldNeedsUpdate = true;
      restore.push(() => {
        mesh.matrix.copy(original);
        mesh.matrixAutoUpdate = auto;
        mesh.matrixWorldNeedsUpdate = true;
      });
    }
  }
  return () => restore.forEach(reset => reset());
}
