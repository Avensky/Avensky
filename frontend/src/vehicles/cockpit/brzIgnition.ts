import { Vector3 } from "three";

// Vehicle metres (+X points to the driver). The face sits 6–12 mm proud
// of the recessed trim to the right of the hazard lamp on Mesh116.
export const BRZ_IGNITION_FACE = new Vector3(-.059, .619, .364);
export const BRZ_IGNITION_NORMAL = new Vector3(.022, .22, -1).normalize();
export const BRZ_IGNITION = BRZ_IGNITION_FACE.clone().addScaledVector(BRZ_IGNITION_NORMAL, .020);

// Both the hand and switch read this transient pose. A stale screen unmount
// must never cancel a press on a newer control. No engine state lives here.
let owner: symbol | undefined;
const gesture = { held: false, phase: 0, push: false };
export function setIgnitionGesture(source: symbol, phase: number, push = false) {
  owner = source;
  gesture.held = true;
  gesture.phase = phase;
  gesture.push = push;
}
export function clearIgnitionGesture(source: symbol) {
  if (owner !== source) return;
  owner = undefined;
  gesture.held = false;
}
export function readIgnitionGesture(): Readonly<typeof gesture> {
  return gesture;
}
