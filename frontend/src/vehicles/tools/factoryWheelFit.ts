import { grSupraInstalled } from "../grSupraInstalled.ts";
import { Box3, Matrix4, Quaternion, Vector3, type Object3D } from "three";

// Visible centers in the unscaled model frame, in metres. Keep the contact
// patch calibration in vehicle_setup.rs independent of cosmetic fit.
type Axle = { track: number; z: number; width?: number };
export const brzTireWidth = 215;
export const factoryAxles = new Map<string, { front: Axle; rear: Axle }>([
  ["charger70", { front: { track: 1.4809, z: 1.6319, width: 225 }, rear: { track: 1.535153, z: -1.292125 } }],
  // Tire centers in the wheel frame (without the protruding callipers).
  ["supra", grSupraInstalled
    ? { front: { track: 1.6164, z: 1.2284, width: 290 }, rear: { track: 1.6206, z: -1.2294, width: 275 } }
    : { front: { track: 1.750, z: 1.239, width: 241 }, rear: { track: 1.730344, z: -1.2271, width: 224 } }],
  ["brz", { front: { track: 1.600, z: 1.313, width: brzTireWidth }, rear: { track: 1.684, z: -1.299, width: brzTireWidth } }],
  ["camaro", { front: { track: 1.420, z: 1.419, width: 245 }, rear: { track: 1.480, z: -1.396, width: 275 } }],
  // R34 track follows the wheel sockets. Width is measured on the tread,
  // excluding the sidewall relief and projecting hardware.
  ["skyline34", { front: { track: 1.4583, z: 1.3365, width: 274 }, rear: { track: 1.4682, z: -1.3011, width: 274 } }],
  ["ae86", { front: { track: 1.440, z: 1.260, width: 185 }, rear: { track: 1.410, z: -1.160, width: 185 } }],
]);

// The AE86 shell is slightly offset from its exported origin. Fit the
// entire 250 x 623 mm assembly to a 185 x 530 mm envelope about its hub.
const ae86Center = -0.02925;
export const ae86Scale = [0.74, 0.85, 0.85] as const;
export const ae86Radius = 0.265;

// Both Camaro axles are offset from model zero. Narrow the exported
// 351 mm assemblies along their spin axes, keeping the rolling radius.
export const camaroCenter = -.0229;
export function camaroWheelScale(corner: string) {
  const axle = factoryAxles.get("camaro")![corner[0].toLowerCase() === "f" ? "front" : "rear"];
  return axle.width! / 351;
}

// The archive Supra exports its tire plane 20.304 mm below model zero.
// Seat the complete stock assemblies 50 mm lower relative to the body so
// the car can use its spring travel without changing tire size or spin axis.
const supra98Lift = .050;
export const supra98Ground = .231226 - .25153 - supra98Lift;
export function seatSupra98Hub(center: Vector3) {
  center.x += Math.sign(center.x) * .017;
  center.y -= supra98Lift;
}

// Timecar has staggered export diameters but a shared simulation contact radius.
// Scale the entire assembly about its authored hub, preserving each contact patch.
const timecarAssembly = { front: { radius: .293, scale: .90 }, rear: { radius: .330, scale: .89 } };
const timecarFitted = new WeakSet<Object3D>();
export function fitTimecarHub(hub: Object3D, corner: string) {
  if (timecarFitted.has(hub)) return;
  const {radius, scale} = timecarAssembly[corner.toLowerCase().startsWith("f") ? "front" : "rear"];
  hub.scale.multiply(new Vector3(.92, scale, scale));
  hub.position.y += radius * (scale - 1);
  hub.updateMatrix();
  timecarFitted.add(hub);
}
export function fitTimecarSnapshot(corner: string, body: Object3D, hub: Object3D) {
  const {radius, scale} = timecarAssembly[corner.toLowerCase().startsWith("f") ? "front" : "rear"];
  // Snapshot positions are overwritten each frame; apply the difference once
  // in chassis space so the visible bottoms meet the server contact plane.
  hub.position.add(new Vector3(0, radius * scale - .3136, 0).applyQuaternion(body.quaternion));
}

// The Interceptor's original rear tires are 17 mm larger in radius
// than its fronts. Register both to the same simulation contact plane.
const staggerOffset = new Vector3();
export function fitInterceptorSnapshot(corner: string, body: Object3D, hub: Object3D) {
  const dy = corner[0] === "f" ? -.0085 : .0085;
  hub.position.add(staggerOffset.set(0, dy, 0).applyQuaternion(body.quaternion));
}

// The Enforcer has 340 mm front and 354 mm rear radii. Retain the
// factory ground plane even with the chassis pitched or rolled.
export function fitEnforcerSnapshot(corner: string, body: Object3D, hub: Object3D) {
  const dy = corner[0] === "f" ? -.0071 : .0071;
  hub.position.add(staggerOffset.set(0, dy, 0).applyQuaternion(body.quaternion));
}

export function seatFactoryHub(model: string, corner: string, center: Vector3) {
  const axles = factoryAxles.get(model);
  if (!axles) return;
  const id = corner.toLowerCase();
  const axle = id[0] === "f" ? axles.front : axles.rear;
  const side = model === "charger70" ? Math.sign(center.x) : id[1] === "l" ? 1 : -1;
  center.x = side * axle.track / 2;
  if (model === "ae86") center.x += ae86Center;
  if (model === "camaro") center.x += camaroCenter;
  center.z = axle.z;
}

// Stock and air use the original simulation mounts. BRZ hydraulic snapshots
// already use the inset mounts. Identify the stock pose in the interpolated
// body frame, and rotate its fixed correction with the body, never the tire.
// Charger sockets face the opposite side from their labels. Prepare the
// complete carrier once, before fitting a replacement rim or steering it.
export function fitChargerFront(hub: Object3D) {
  const axle = factoryAxles.get("charger70")!.front;
  if (Math.abs(Math.abs(hub.position.x) - contactAxles.charger70.front.track / 2) > .003) return;
  hub.scale.x *= axle.width! / 280;
  seatFactoryHub("charger70", "front", hub.position);
  hub.updateMatrix();
}
const contactAxles = {
  charger70: { front: { track: 1.5409, z: 1.6319 }, rear: { track: 1.5351, z: -1.2921 } },
  supra: { front: { track: 1.698, z: 1.239 }, rear: { track: 1.778, z: -1.227 } },
  ae86: { front: { track: 1.35, z: 1.27 }, rear: { track: 1.35, z: -1.11 } },
  brz: { front: { track: 1.68, z: 1.38 }, rear: { track: 1.78, z: -1.22 } },
  camaro: { front: { track: 1.60, z: 1.485 }, rear: { track: 1.60, z: -1.325 } },
};
// Socket labels on the Supra are reversed. Use the signed physical side
// after wheel extraction, without changing the exported wheel pivots.
export function seatSupraHub(center: Vector3) {
  const end = center.z > 0 ? "front" : "rear";
  const axle = factoryAxles.get("supra")![end];
  if (Math.abs(center.z - axle.z) > .008 || Math.abs(Math.abs(center.x) - axle.track / 2) > .06) return;
  center.x = Math.sign(center.x) * axle.track / 2;
  center.z = axle.z;
}
const local = new Vector3(), inverseBody = new Quaternion();
export function fitMovingHub(model: keyof typeof contactAxles, corner: string, body: Object3D, center: Vector3) {
  const end = corner[0] === "f" ? "front" : "rear";
  const sim = contactAxles[model][end];
  const target = factoryAxles.get(model)![end];
  local.copy(center).sub(body.position).applyQuaternion(inverseBody.copy(body.quaternion).invert());
  if (Math.abs(local.z - sim.z) > 0.008 || Math.abs(Math.abs(local.x) - sim.track / 2) > 0.012) return;
  local.set(Math.sign(local.x) * (target.track - sim.track) / 2, 0, target.z - sim.z);
  if (model === "ae86") {
    local.x += ae86Center;
    local.y = ae86Radius - 0.31;
  }
  if (model === "camaro") local.x += camaroCenter;
  center.add(local.applyQuaternion(body.quaternion));
}

// An exported object origin is not necessarily the tire center. Move
// complete assemblies on owned garage clones before creating spin pivots.
const fitted = new WeakSet<Object3D>();
export function fitFactoryWheels(root: Object3D, model: string) {
  if (model === "supra" || model === "charger70" || model === "skyline34" || !factoryAxles.has(model) || fitted.has(root)) return;
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const moves: { part: Object3D; matrix: Matrix4 }[] = [];
  for (const corner of ["FL", "FR", "RL", "RR"]) {
    const wheel = root.getObjectByName(model === "camaro" ? corner + "_WHEEL" :
      (model === "ae86" ? "Wheel_" : "WHEEL_") + corner);
    const tire = model === "camaro" ? wheel?.getObjectByName(corner + "_TIRE") : wheel;
    if (!wheel || !tire) return;
    const box = new Box3().setFromObject(tire, true);
    if (box.isEmpty()) return;
    const center = box.getCenter(new Vector3()).applyMatrix4(inverse);
    const target = center.clone();
    seatFactoryHub(model, corner, target);
    const transform = new Matrix4();
    if (model === "ae86") {
      target.y *= ae86Scale[1];
      transform.makeScale(...ae86Scale);
    }
    if (model === "camaro") transform.makeScale(camaroWheelScale(corner), 1, 1);
    transform.premultiply(new Matrix4().makeTranslation(target))
      .multiply(new Matrix4().makeTranslation(center.clone().negate()));
    if (target.distanceTo(center) > 0.14) return;
    const parts = [wheel];
    const brake = model === "ae86" ? root.getObjectByName("Caliper_" + corner)
      : root.getObjectByName(corner + "_BRAKE_CALIPER");
    if (brake && !wheel.getObjectById(brake.id)) parts.push(brake);
    for (const part of parts) {
      if (!part.parent) return;
      const parent = part.parent.matrixWorld.clone().invert().multiply(root.matrixWorld);
      const matrix = parent.multiply(transform).multiply(inverse).multiply(part.matrixWorld);
      moves.push({ part, matrix });
    }
  }
  for (const { part, matrix } of moves) {
    matrix.decompose(part.position, part.quaternion, part.scale);
    part.updateMatrix();
  }
  fitted.add(root);
}
