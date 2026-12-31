import { Matrix4, Vector3, type Object3D } from "three";
import { hasProfile, profile } from "../../vehicles/tuning/geometry.ts";
import { vehicleSystems } from "../../vehicles/vehicleSystems.ts";

type Footprint = { width: number; length: number };
type Tire = { x: number; z: number; shoulder: number; hub?: Object3D; rest?: Vector3 };

// Track and wheelbase come from the same measured axles as the tuning editor.
// A reduced exterior can use those measurements even when its wheels are baked.
function bindTires(frame: Object3D, model: string, footprint?: Footprint, workshop = false) {
  const tires: Tire[] = [];
  if (!model || vehicleSystems(model) !== "road") return tires;
  const dimensions = hasProfile(model) ? profile(model) : null;
  if (!dimensions && !footprint) return tires;
  const hubs = new Map<string, Object3D>();
  if (workshop) frame.traverse(node => {
    const corner = /^(?:WHEEL_(FL|FR|RL|RR)|(FL|FR|RL|RR)_WHEEL)$/i.exec(node.name);
    if (corner) hubs.set((corner[1] ?? corner[2]).toUpperCase(), node);
  });
  for (const end of ["front", "rear"] as const) {
    const axle = dimensions?.[end];
    const track = axle?.track ?? footprint!.width * .79;
    const z = axle?.z ?? footprint!.length * (end === "front" ? .30 : -.30);
    const shoulder = (axle?.width ?? 220) * .00045; // 90% of the section width, in metres
    for (const side of ["L", "R"]) {
      const hub = hubs.get((end === "front" ? "F" : "R") + side);
      const rest = hub && frame.worldToLocal(hub.getWorldPosition(new Vector3()));
      // Left is +X in some exports and -X in others. Pivot origins can also
      // sit on the disc, so only use their displacement from the rest pose.
      const sign = rest ? Math.sign(rest.x) : side === "L" ? -1 : 1;
      tires.push({ x: sign * track / 2, z, shoulder, hub, rest });
    }
  }
  return tires;
}

export function createTireSampler() {
  let source: Object3D | undefined, visual: Object3D | undefined, id = "";
  let tires: Tire[] = [];
  const toDeck = new Matrix4(), inverse = new Matrix4(), point = new Vector3(), shift = new Vector3();
  return (frame: Object3D, deck: Object3D, model: string, press: (x: number, z: number) => void,
    footprint?: Footprint, workshop = false) => {
    if (frame !== source || model !== id || frame.children[0] !== visual) {
      source = frame;
      visual = frame.children[0];
      id = model;
      tires = bindTires(frame, model, footprint, workshop);
    }
    if (!tires.length) return;
    frame.updateWorldMatrix(true, false);
    deck.updateWorldMatrix(true, false);
    toDeck.copy(deck.matrixWorld).invert().multiply(frame.matrixWorld);
    if (workshop) inverse.copy(frame.matrixWorld).invert();
    for (const tire of tires) {
      shift.set(0, 0, 0);
      if (tire.hub && tire.rest) {
        tire.hub.getWorldPosition(shift).applyMatrix4(inverse).sub(tire.rest);
        if (shift.y > .025) continue; // front axle airborne during a hydraulic hop
      }
      // Sample both sides of the tread. Shared cells coalesce in deck.press.
      for (let side = -1; side <= 1; side += 2) {
        point.set(tire.x + shift.x + side * tire.shoulder, 0, tire.z + shift.z).applyMatrix4(toDeck);
        press(point.x, point.z);
      }
    }
  };
}
