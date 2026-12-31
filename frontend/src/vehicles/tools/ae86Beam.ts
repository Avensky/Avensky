import { MathUtils, type Vector3 } from "three";
import { AE_HINGE } from "./roadLensData.ts";

// The low-beam axis clears both sides of the grille at 20 degrees. Leave
// two degrees for alignment, then bring up the beam as the lid rises.
export const ae86BeamClear = MathUtils.degToRad(22);
export const ae86BeamOpen = MathUtils.degToRad(50);
export function ae86BeamPower(lift: number) {
  return MathUtils.smoothstep(-lift, ae86BeamClear, ae86BeamOpen);
}

// The mount is inside the sealed beam. The outer pane lies 15 mm ahead
// when raised. Rotate the extra 25 mm with the lid, leaving 10 mm clearance.
const forward = .025 * Math.cos(Math.PI / 3);
const down = .025 * Math.sin(Math.PI / 3);
export function setAe86BeamOrigin(out: Vector3, mount: readonly number[], lift: number) {
  const dy = mount[1] - AE_HINGE[1] - down, dz = mount[2] - AE_HINGE[2] + forward;
  const c = Math.cos(lift), s = Math.sin(lift);
  return out.set(mount[0], AE_HINGE[1] + c * dy - s * dz, AE_HINGE[2] + s * dy + c * dz);
}
