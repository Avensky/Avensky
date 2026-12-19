// Offline inspection of the two original GLBs. Never install a donor car in a live scene.
import { Group, Matrix4, Vector3 } from "three";
import { partitionVehicleMesh } from "../src/game/preview/ae86DriverDoor.ts";
import { GARAGE_STATIONS } from "../src/game/preview/garageStations.ts";
import { ae86ExhaustRanges } from "./garage-parts.mjs";
import { visibleParts } from "./garage-tire-fit.mjs";

// Match the garage hand rig's rim extrema. The protruding hub biases a box center.
function rimFrame(mesh) {
  const left = new Vector3(Infinity, 0, 0), right = new Vector3(-Infinity, 0, 0);
  const bottom = new Vector3(0, Infinity, 0), top = new Vector3(0, -Infinity, 0);
  const point = new Vector3();
  for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
    mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
    if (point.x < left.x) left.copy(point);
    if (point.x > right.x) right.copy(point);
    if (point.y < bottom.y) bottom.copy(point);
    if (point.y > top.y) top.copy(point);
  }
  return { width: right.x - left.x, center: left.clone().lerp(right, .5),
    tilt: Math.atan2(top.z - bottom.z, top.y - bottom.y) };
}

export function previewBrzWheelOnAe86(donor, host) {
  const source = donor.clone(true), root = host.clone(true);
  source.updateMatrixWorld(true);
  root.updateMatrixWorld(true);
  const before = visibleParts(root);
  const wheel = root.getObjectByName("SteeringWheel");
  const trim = root.getObjectsByProperty("isMesh", true).find(mesh =>
    mesh.material.name === "Trim2.002" && mesh.geometry.index?.count === 89664);
  if (wheel?.material?.name !== "SteeringWheel.002" || wheel.geometry.index?.count !== 44532 ||
      wheel.geometry.index.getX(10549 * 3) !== 7984 || trim?.geometry.attributes.position.count !== 19888 ||
      Math.abs(trim.geometry.attributes.position.getX(0) - .44001) > .0001) throw Error("Unknown AE86 topology");
  const parts = GARAGE_STATIONS.brz.steeringParts.map((name, i) => {
    const matches = source.getObjectsByProperty("name", name);
    const mesh = matches[0];
    if (matches.length !== 1 || !mesh.isMesh || mesh.isSkinnedMesh ||
        mesh.geometry.index?.count !== [24, 2358, 14739][i]) throw Error("Unknown BRZ steering wheel at " + name);
    return mesh;
  });
  const from = rimFrame(parts[2]), target = rimFrame(wheel);
  const scale = target.width / from.width;
  if (!(scale > .8 && scale < 1.2)) throw Error("Outside the wheel fit range");
  const pivot = new Group();
  pivot.position.copy(target.center);
  pivot.rotation.x = target.tilt;
  pivot.scale.setScalar(scale);
  const toRim = new Matrix4().makeRotationX(-from.tilt)
    .multiply(new Matrix4().makeTranslation(-from.center.x, -from.center.y, -from.center.z));
  for (const mesh of parts) {
    const copy = mesh.clone(false);
    copy.matrixAutoUpdate = false;
    copy.matrix.multiplyMatrices(toRim, mesh.matrixWorld);
    pivot.add(copy);
  }
  root.attach(pivot);

  // Keep the fixed column boot. Split the AE86's single outlet for inspection,
  // leaving the larger twin-exit BRZ muffler on its donor.
  const originalWheel = wheel.geometry, originalTrim = trim.geometry;
  const column = partitionVehicleMesh(wheel, [[10549, 14837]]);
  wheel.geometry = column.door;
  const pipe = partitionVehicleMesh(trim, ae86ExhaustRanges);
  const exhaust = trim.clone(false);
  exhaust.name = "AE86_EXHAUST";
  exhaust.geometry = pipe.door;
  trim.geometry = pipe.body;
  trim.parent.add(exhaust);
  root.updateMatrixWorld(true);
  const after = visibleParts(root);
  return { root, before, after, pivot, scale, target, wheel, trim, exhaust, restore() {
    pivot.removeFromParent();
    exhaust.removeFromParent();
    wheel.geometry = originalWheel;
    trim.geometry = originalTrim;
    for (const g of [column.body, column.door, pipe.body, pipe.door]) g.dispose();
    root.updateMatrixWorld(true);
  } };
}
