import { MeshPhysicalMaterial, MeshStandardMaterial, Vector3, type Mesh } from "three";
import { applyWindowTone, DEFAULT_WINDOW_TONE } from "../../game/preview/windowTones.ts";
import { createVehicleMaterial } from "./vehicleMaterials.ts";

// W09 packs the instrument cover, windshield, door panes and two corner
// lenses into one draw. The rear glass also borrows the same material.
export function fitTrxWindshield(mesh: Mesh) {
  const source = mesh.material, g = mesh.geometry, index = g.index;
  if (mesh.name !== "RAM09_33_Mesh019" || mesh.parent?.name !== "RAM09_Cab" ||
      !(source instanceof MeshStandardMaterial) || source.name !== "Smoked safety glass" ||
      !source.transparent || source.map || source.normalMap || source.alphaMap || source.vertexColors ||
      g.groups.length || g.attributes.position?.count !== 495 || g.attributes.normal?.count !== 495 ||
      !index || index.count !== 1092) return;

  const start = 41 * 3, end = start + 107 * 3;
  const first = 43, limit = 232, p = g.attributes.position;
  // Reject a re-export with moved glass, reordered faces or shared vertices.
  for (let i = 0; i < index.count; i++) {
    const v = index.getX(i);
    if (v >= p.count || (i >= start && i < end) !== (v >= first && v < limit)) return;
  }
  for (let i = first; i < limit; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (!(Math.abs(x) < .8 && y > 1.42 && y < 1.84 && z > .7 && z < 1.41)) return;
  }

  const pane = createVehicleMaterial(source, true, "review-w09-trx-recovery");
  if (!(pane instanceof MeshPhysicalMaterial)) { pane.dispose(); return; }
  pane.name = "TRX windshield";
  pane.userData.cabinWindow = true;
  applyWindowTone([pane], DEFAULT_WINDOW_TONE);

  const copy = g.clone(), normal = copy.attributes.normal, direction = new Vector3();
  // The 99 distinct pane points have 189 split normals. Use the gradient
  // of the fitted curved sheet z = 1.16573 - .35467x² - 1.60521y
  // - .50195y² + .08293x²y (metres). Keep its inward winding and every
  // gasket contact. Matching points now reflect the same environment.
  for (let i = first; i < limit; i++) {
    const x = p.getX(i) - .0052, y = p.getY(i) - 1.63;
    direction.set((-.70934 + .16586 * y) * x, -1.60521 - 1.0039 * y + .08293 * x * x, -1).normalize();
    normal.setXYZ(i, direction.x, direction.y, direction.z);
  }
  const order = Array.from(index.array as ArrayLike<number>);
  const windshield = order.splice(start, end - start);
  copy.setIndex(order.concat(windshield));
  copy.addGroup(0, order.length, 0);
  copy.addGroup(order.length, windshield.length, 1);
  mesh.geometry = copy;
  const slots = [source, pane];
  mesh.material = slots;
  return () => {
    if (mesh.geometry === copy) mesh.geometry = g;
    if (mesh.material === slots) mesh.material = source;
    copy.dispose();
    pane.dispose();
  };
}
