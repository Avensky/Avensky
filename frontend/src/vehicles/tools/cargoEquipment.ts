import { rememberCargoPlate } from "../cosmetics/trialPlateFit.ts";
import { carrierEquipment } from "./carrierEquipment.ts";
import { vanDoors } from "./vanDoors.ts";
import { Quaternion, Vector3, type Box3, type Object3D } from "three";

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const deg = Math.PI / 180;

function smooth(t: number, from: number, to: number) {
  const u = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return u * u * (3 - 2 * u);
}

// The rig axes belong to the source groups, not the garage turntable.
// Reapply the authored pose on every sample so reversals cannot drift.
function hinge(object: Object3D, axis: Vector3) {
  const parked = object.quaternion.clone(), position = object.position.clone();
  const rotation = new Quaternion();
  return (degrees: number, unlatch = 0) => {
    object.quaternion.copy(parked).premultiply(rotation.setFromAxisAngle(axis, degrees * deg));
    object.position.copy(position).addScaledVector(Y, unlatch);
  };
}

function doors(parent: Object3D, positive: string, negative: string, axis: Vector3) {
  const a = parent.getObjectByName(positive), b = parent.getObjectByName(negative);
  if (!a || !b || !a.parent || a.parent !== b.parent || a.position.x <= 0 || b.position.x >= 0) return;
  const left = hinge(a, axis), right = hinge(b, axis);
  return (degrees: number, unlatch = 0) => {
    left(-degrees, unlatch);
    right(degrees, unlatch);
  };
}

export function cargoEquipment(id: string, root: Object3D) {
  if (id === "stage-heavy-truck-02") return carrierEquipment(root);
  if (id === "stage-van") return vanDoors(root);
  if (id === "review-silverado-centennial") {
    const bed = root.getObjectByName("CEN_Bed");
    const hatch = bed?.getObjectByName("CEN_Hatch"), gate = bed?.getObjectByName("CEN_Tailgate");
    if (!bed || !hatch || !gate || gate.parent !== bed || hatch.parent?.parent !== bed) return;
    const lift = hinge(hatch,X), lower = hinge(gate,X), camper = hatch.parent;
    const stays = [bed.getObjectByName("CEN_StayL"),bed.getObjectByName("CEN_StayR")];
    const start = new Vector3(), span = new Vector3();
    // The glass overlaps the gate seal. Lift it first and close it last.
    const set = (t: number) => {
      lift(73 * smooth(t,0,.46));
      const travel = smooth(t,camper.visible ? .46 : 0,1);
      lower(-90 * travel);
      stays.forEach((stay,i) => {
        if (!stay) return;
        stay.visible = travel > .03;
        if (!stay.visible) return;
        const side = i ? 1 : -1;
        start.set(side*.789,1.49,-2.756);
        span.set(side*.767,.464,.037).applyQuaternion(gate.quaternion).add(gate.position).sub(start);
        stay.position.copy(start).addScaledVector(span,.5);
        stay.scale.y = span.length();
        stay.quaternion.setFromUnitVectors(Y,span.normalize());
      });
    };
    return {
      label: "Bed access", seconds: 2.2, set, reset: () => set(0),
      stops: [{ name: "Closed", at: 0 }, { name: "Lift glass", at: .46 }, { name: "Lower gate", at: 1 }],
    };
  }
  if (id === "stage-medium-truck") {
    const base = root.getObjectByName("SKU0281_MediumTruck01");
    const arm = base?.getObjectByName("Elevator01"), tray = base?.getObjectByName("Elevator02");
    if (!base || !arm || arm.parent !== base || !tray || tray.parent !== arm ||
        !arm.getObjectByName("Elevator01_MediumTruck01_0") || !tray.getObjectByName("Elevator02_MediumTruck01_0") ||
        Math.abs(tray.position.z + 57.235) > .01 || Math.abs(arm.position.z + 125.794) > .01) return;
    const rear = doors(base, "DoorL", "DoorR", Z);
    if (!rear) return;
    const lift = hinge(arm, X), fold = hinge(tray, X);
    const set = (t: number) => {
      // Clear the folded platform before unlatching the doors. Slide them
      // back 1 cm to clear the frame before swinging the original hinges.
      const angle = 45.5 * smooth(t, .40, .62) - 93.5 * smooth(t, .62, .95);
      lift(angle);
      // Counter-rotate the platform on its arms to keep the loading floor
      // level, then ease the tapered end down onto the pad.
      fold(-90 * smooth(t, 0, .21) - angle - 3.88 * smooth(t, .95, 1));
      rear(95 * smooth(t, .24, .40), smooth(t, .21, .24));
    };
    return {
      label: "Rear liftgate", seconds: 8, set, reset: () => set(0),
      stops: [{ name: "Stowed", at: 0 }, { name: "Cargo floor", at: .62 }, { name: "Ground", at: 1 }],
    };
  }
  if (id === "review-sprinter-2006") rememberCargoPlate(root);
  const rear = id === "stage-heavy-truck-01"
    ? doors(root, "BigTruck0102DoorL", "BigTruck0102DoorR", Y)
    : id === "review-sprinter-2006" ? doors(root, "Porte_2", "Porte_1", Y) : undefined;
  if (!rear) return;
  return {
    label: "Cargo doors", seconds: 1.7, set: (t: number) => rear(92 * smooth(t, 0, 1)), reset: () => rear(0),
    stops: [{ name: "Closed", at: 0 }, { name: "Open", at: 1 }],
  };
}

// Framing only. Keep the source bounds used by engine and tire views.
export function equipmentBounds(bounds: Box3, id: string) {
  const box = fittedBounds(bounds,id);
  if (id === "stage-heavy-truck-02") box.min.z -= 2.1;
  if (id === "stage-van") box.min.z -= 1.15;
  // Rear travel is independent of any front guard on the same truck.
  if (id === "review-silverado-centennial") box.min.z = Math.min(box.min.z,-3.46);
  return box;
}

function fittedBounds(bounds: Box3, id: string) {
  const box = bounds.clone();
  if (id === "stage-heavy-truck-03") {
    box.max.y += 2.1;
    box.max.x += .45;
    box.min.x -= .45;
  } else if (id === "stage-garbage-truck") box.min.z -= 1.1;
  // The Summit 18 brush guard sits beyond the factory winch.
  else if (id === "review-silverado-centennial") box.max.z = Math.max(box.max.z, 3.08);
  else if (id === "stage-medium-truck") box.min.z -= 1.6;
  else if (id === "stage-heavy-truck-01") box.min.z -= 1.3;
  else if (id === "review-sprinter-2006") box.min.z -= .9;
  return box;
}
