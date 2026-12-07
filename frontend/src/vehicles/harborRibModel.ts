import { Box3, Group, Vector3, type Object3D } from "three";

// The Burke carries three copies. The unsuffixed parts form one tender with
// its outboard at -Z. The ship's davits and cradles stay on the parent ship.
const tenderParts = ["boat_rubber", "boat_floor", "boat_engine"];

export function prepareHarborRib(source: Object3D): Group {
  source.updateWorldMatrix(true, true);
  const shipLocal = source.matrixWorld.clone().invert();
  const parts = new Group();
  for (const name of tenderParts) {
    const part = source.getObjectByName(name);
    if (!part) throw new Error(`Missing Harbor RIB part: ${name}`);
    const instance = part.clone(true);
    instance.matrix.multiplyMatrices(shipLocal, part.matrixWorld);
    instance.matrixAutoUpdate = false;
    parts.add(instance);
  }

  // Keep the hull in metres around its own keel. Centering the full source
  // scene would put the RIB several metres away from the simulated body.
  const bounds = new Box3().setFromObject(parts, true);
  const center = bounds.getCenter(new Vector3());
  parts.position.set(-center.x, -bounds.min.y, -center.z);
  return new Group().add(parts);
}
