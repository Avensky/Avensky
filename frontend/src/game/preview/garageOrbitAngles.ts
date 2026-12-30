import type { Spherical, Vector3 } from "three";

// Stay just short of the poles so the horizon has a stable up direction.
export const GARAGE_POLE_MARGIN = .005;
const maxElevation = Math.PI / 2 - GARAGE_POLE_MARGIN;

export function clampGarageElevation(radians: number) {
  return Math.max(-maxElevation, Math.min(maxElevation, radians));
}

/** Limit the orbit angles before computing the eye. Moving the eye afterwards
 * changes its distance and can push it inside the subject being framed. */
export function orbitGarageCamera(position: Vector3, target: Vector3, yaw: number, pitch: number,
  sphere: Spherical, ceiling = Infinity) {
  sphere.setFromVector3(position.sub(target));
  const basePolar = sphere.phi;
  const polarAt = (y: number) => Math.acos(Math.max(-1, Math.min(1, (y - target.y) / sphere.radius)));
  const lowest = Math.min(Math.PI - GARAGE_POLE_MARGIN, polarAt(.30));
  const highest = Math.max(GARAGE_POLE_MARGIN, polarAt(ceiling));
  sphere.theta += yaw;
  sphere.phi = Math.max(highest, Math.min(lowest, basePolar + pitch));
  position.setFromSpherical(sphere).add(target);
  return sphere.phi - basePolar;
}

/** The resting view repeats every revolution. Ease to the nearest equivalent heading. */
export function nearestRestYaw(yaw: number) {
  const turn = Math.PI * 2;
  return Math.round(yaw / turn) * turn;
}
