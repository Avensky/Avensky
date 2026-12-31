// Neutral inspection copies only. Never apply to the physics chassis.
import { Box3, Matrix4, Vector3 } from "three";

const corners = ["FL", "FR", "RL", "RR"];
function tire(root, hub, pattern) {
  const found = [];
  root.getObjectByName(hub)?.traverseVisible(node => {
    if (node.isMesh && !Array.isArray(node.material) && pattern.test(node.material.name)) found.push(node);
  });
  if (found.length !== 1 || found[0].isSkinnedMesh || found[0].children.length)
    throw Error("Missing or ambiguous tire at " + hub);
  return found[0];
}

export function visibleParts(root) {
  let submissions = 0, triangles = 0;
  root.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const g = mesh.geometry;
    if (Array.isArray(mesh.material)) {
      for (const group of g.groups) if (mesh.material[group.materialIndex]?.visible) {
        submissions++;
        triangles += group.count / 3;
      }
    } else if (mesh.material.visible) {
      submissions++;
      triangles += (g.index?.count ?? g.attributes.position.count) / 3;
    }
  });
  return { submissions, triangles };
}

// Keep the neutral host wheel center and outer envelope. This is not a
// certification of bead, fender or suspension clearance. Rims stay on the host.
export function previewAe86TiresOnBrz(donor, host) {
  const source = donor.clone(true), root = host.clone(true);
  source.updateMatrixWorld(true);
  root.updateMatrixWorld(true);
  const before = visibleParts(root);
  const wheels = corners.map(corner => {
    const from = tire(source, "Wheel_" + corner, /^TireMaterial\.002$/);
    const stock = tire(root, "WHEEL_" + corner, /_Impreza_WRX_EXT_Tyre$/);
    const a = new Box3().setFromObject(from, true), b = new Box3().setFromObject(stock, true);
    const scale = b.getSize(new Vector3()).divide(a.getSize(new Vector3()));
    if (scale.toArray().some(n => !Number.isFinite(n) || n < .9 || n > 1.1))
      throw Error("Outside the pilot fit range at " + corner);
    const center = b.getCenter(new Vector3()), original = a.getCenter(new Vector3());
    if (center.x * original.x <= 0 || center.z * original.z <= 0) throw Error("Wheel side mismatch at " + corner);
    const replacement = from.clone(false);
    replacement.name = "AE86_TIRE_" + corner;
    replacement.matrixAutoUpdate = false;
    replacement.matrix.copy(stock.parent.matrixWorld).invert()
      .multiply(new Matrix4().makeTranslation(center.x, center.y, center.z))
      .multiply(new Matrix4().makeScale(scale.x, scale.y, scale.z))
      .multiply(new Matrix4().makeTranslation(-original.x, -original.y, -original.z))
      .multiply(from.matrixWorld);
    return { corner, from, stock, replacement, scale, target: b };
  });
  for (const { stock, replacement } of wheels) {
    stock.visible = false;
    stock.parent.add(replacement);
  }
  root.updateMatrixWorld(true);
  const after = visibleParts(root);
  return { root, wheels, before, after, restore() {
    for (const { stock, replacement } of wheels) {
      replacement.removeFromParent();
      stock.visible = true;
    }
    root.updateMatrixWorld(true);
  } };
}
