/** On-foot controls own a heading, independently of the temporary camera orbit.
 * Positive X turns to screen-right behind the actor; positive Z walks forward.
 */
export const HUB_TURN_SPEED = 2.45;
export const wrapHubYaw = (yaw: number) => Math.atan2(Math.sin(yaw), Math.cos(yaw));
const axis = (value: number) => Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;

export function steerHubMotion(yaw: number, turn: number, advance: number, delta: number) {
  const dt = Number.isFinite(delta) ? Math.max(0, Math.min(.1, delta)) : 0;
  const facing = wrapHubYaw((Number.isFinite(yaw) ? yaw : 0) - axis(turn) * HUB_TURN_SPEED * dt);
  const speed = axis(advance);
  return { x: Math.sin(facing) * speed, z: Math.cos(facing) * speed, yaw: facing };
}

export function followHubYaw(current: number, target: number, delta: number) {
  const dt = Math.max(0, Math.min(.1, Number.isFinite(delta) ? delta : 0));
  return wrapHubYaw(current + wrapHubYaw(target - current) * (1 - Math.exp(-dt * 12)));
}

export function returnHubOrbit(orbit: number, delta: number) {
  const next = orbit * Math.exp(-Math.max(0, Math.min(.1, delta)) * 5);
  return Math.abs(next) < .001 ? 0 : next;
}
