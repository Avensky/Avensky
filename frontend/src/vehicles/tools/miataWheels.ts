import { Group, Matrix4, Mesh, MeshStandardMaterial, Vector3, type Object3D } from "three";
import { finishRegisteredAlloy, finishWheel } from "./fleetFinish.ts";
import { sharedFleetRoughness } from "./fleetMaterialLibrary.ts";
import { registerWheelHub } from "./wheelAxis.ts";

// Corner numbers differ between the six-spoke rims and their tires/brakes.
const corners = [
  ["002", "002", -.6883, 1.1299], ["003", "", .6833, 1.1299],
  ["004", "003", -.7183, -1.1298], ["001", "001", .7233, -1.1298],
] as const;

function inspect(root: Object3D, [number, rim, x, z]: typeof corners[number]) {
  const brake = "amdb11_brakedisc_FR" + number + "_amdb11_";
  const parts = [
    ["Object_4" + number + "_Scene_-_Root002_0", "Scene_-_Root.002", 6491, 37311],
    ["RLA_miata_wheel" + rim + "_RRpbrAluminumSemiPolish_0", "RRpbrAluminumSemiPolish", 5928, 14820],
    [brake + "brake002_0", "amdb11_brake.002", 595, 840],
    [brake + "misc002_0", "amdb11_misc.002", 462, 840],
    [brake + "misc_chrome002_0", "amdb11_misc_chrome.002", 1913, 3630],
    [brake + "caliper002_0", "amdb11_caliper.002", 3342, 10416],
    [brake + "badging002_0", "amdb11_badging.002", 6, 6],
  ] as const;
  const draws: { mesh: Mesh; frame: Matrix4; parent: Matrix4; center: Vector3; angle: number }[] = [];
  const side = Math.sign(x), steers = z > 0;
  for (const [name, material, vertices, indices] of parts) {
    const mesh = root.getObjectByName(name);
    if (!(mesh instanceof Mesh) || !mesh.visible || mesh.children.length || "isSkinnedMesh" in mesh ||
        !(mesh.material instanceof MeshStandardMaterial) || mesh.material.name !== material ||
        mesh.geometry.attributes.position?.count !== vertices || mesh.geometry.index?.count !== indices ||
        mesh.geometry.groups.length) return;
    const parent = new Matrix4();
    for (let p = mesh.parent; p && p !== root; p = p.parent) parent.premultiply(p.matrix);
    const frame = parent.clone().multiply(mesh.matrix);
    const axis = new Vector3(1, 0, 0).transformDirection(frame);
    const angle = Math.atan(axis.y / axis.x);
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const center: Vector3 = mesh.geometry.boundingBox.getCenter(new Vector3()).applyMatrix4(frame);
    const wheel = draws.length < 2;
    if (!(Math.abs(angle - side * (wheel ? .08727 : .05196)) < .001 && Math.abs(axis.z) < .001 &&
          Math.abs(center.x - x) < (wheel ? .002 : .17) && Math.abs(center.y - .2998) < (wheel ? .002 : .022) &&
          Math.abs(center.z - z) < (draws.length < 4 ? .002 : .16))) return;
    draws.push({ mesh, frame, parent, center, angle });
  }

  // The donor uses 256 mm tires and tucks the rims under the arches. Seat
  // the narrower road tires on the same axle lines with room to steer.
  const center = new Vector3(side * (steers ? .659 : .712), .2938, z);
  const size = new Matrix4().makeScale(steers ? .8 : .86, .98, .98);
  const tilt = new Matrix4().makeRotationZ(draws[0].angle);
  for (const [i, draw] of draws.entries()) {
    // Brake geometry has its own 3 degree tilt. Level the whole assembly
    // around the disc before applying the tire's 5 degree camber once.
    const origin = draws[Math.min(i, 2)].center;
    const offset = (origin.x - x) / Math.cos(draws[0].angle);
    draw.frame.premultiply(new Matrix4().makeTranslation(-origin.x, -origin.y, -origin.z))
      .premultiply(new Matrix4().makeRotationZ(-draw.angle))
      .premultiply(new Matrix4().makeTranslation(offset, 0, 0))
      .premultiply(size);
  }
  return { center, tilt, steers, draws };
}

type Corner = NonNullable<ReturnType<typeof inspect>>;
const rolling = new WeakMap<Object3D, Corner[]>();
function measure(root: Object3D) {
  root.updateWorldMatrix(true, true);
  const hubs = corners.map(corner => inspect(root, corner));
  if (hubs.every((hub): hub is Corner => !!hub)) return hubs;
}

function place(mesh: Mesh, matrix: Matrix4) {
  mesh.matrixAutoUpdate = false;
  mesh.matrix.copy(matrix);
  mesh.matrixWorldNeedsUpdate = true;
}

export function miataWheels(root: Object3D, steering: Group) {
  const hubs = measure(root);
  if (!hubs) return;
  rolling.set(root, hubs);
  return hubs.map(({ center, steers, tilt, draws }) => {
    const pivot = new Group(), carrier = new Group(), spin = new Group();
    pivot.position.copy(center);
    registerWheelHub(pivot, new Vector3().setFromMatrixColumn(tilt, 0));
    carrier.setRotationFromMatrix(tilt);
    steering.add(pivot);
    pivot.add(carrier);
    carrier.add(spin);
    for (const [i, { mesh, frame }] of draws.entries()) {
      place(mesh, frame);
      // Rotor and hub rotate. The caliper and retaining clips steer only.
      (i < 4 ? spin : carrier).add(mesh);
    }
    return { pivot, spin, definition: { name: steers ? "front" : "rear", left: center.x < 0, steers, center: center.toArray() } };
  });
}

export function miataHubHeight(parked: number, sample: number, nominal: number, steer: number) {
  // Lock brings the tread shoulder under the front lip. Limit only the
  // visual bump travel and retain the full downstroke on either axle.
  const stop = .016 - .014 * Math.min(1, Math.abs(steer) / .5);
  return Number.isFinite(sample - nominal + steer) ? parked + Math.max(-.08, Math.min(stop, sample - nominal)) : parked;
}

export function prepareMiataWheels(root: Object3D) {
  const moving = rolling.get(root);
  const hubs = moving ?? measure(root);
  if (!hubs) return;
  const undo: (() => void)[] = [];
  const materials = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  for (const { center, draws, tilt } of hubs) {
    const world = tilt.clone().setPosition(center);
    for (const [i, { mesh, parent, frame }] of draws.entries()) {
      if (!moving) {
        const before = mesh.matrix.clone(), auto = mesh.matrixAutoUpdate;
        place(mesh, parent.invert().multiply(world).multiply(frame));
        undo.push(() => { place(mesh, before); mesh.matrixAutoUpdate = auto; });
      }
      if (i === 6) {
        mesh.visible = false;
        undo.push(() => { mesh.visible = true; });
      }
      if (i > 1 || !(mesh.material instanceof MeshStandardMaterial)) continue;
      const source = mesh.material;
      let finish = materials.get(source);
      if (!finish) {
        finish = source.clone();
        if (i === 0) finishWheel(finish, "rubber");
        else finishRegisteredAlloy(finish);
        if (!finish.roughnessMap && mesh.geometry.attributes.uv) {
          finish.roughnessMap = sharedFleetRoughness(i ? "brushed-alloy" : "rubber-micrograin");
        }
        materials.set(source, finish);
      }
      mesh.material = finish;
      undo.push(() => { if (mesh.material === finish) mesh.material = source; });
    }
  }
  return () => {
    for (const restore of undo.splice(0)) restore();
    for (const finish of materials.values()) finish.dispose();
    materials.clear();
  };
}
