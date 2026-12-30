// Low-speed bicycle kinematics in garage metres, with the vehicle's nose on +Z.
import { GARAGE_BAY_DOORS, garageDoorWallPanels } from "./garageDoorLayout.ts";
import { GARAGE_FLOOR_BOUNDS, GARAGE_PARKING, GARAGE_PARKING_OBSTACLES, garageFootprintsOverlap, type GarageParkingObstacle } from "./garageServiceLayout.ts";

export type CarFootprint = { width: number; length: number; height: number };
export type GarageCarPose = { x: number; z: number; yaw: number; speed: number };
export type ParkingInput = { throttle: number; steer: number; brake: number };

export function initialGaragePose(): GarageCarPose {
  return { x: GARAGE_PARKING.position[0], z: GARAGE_PARKING.position[2], yaw: GARAGE_PARKING.yaw, speed: 0 };
}

export function bodySpan(footprint: CarFootprint, yaw: number) {
  const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
  return { x: (c * footprint.width + s * footprint.length) / 2, z: (s * footprint.width + c * footprint.length) / 2 };
}

const wallZ = GARAGE_BAY_DOORS[0].position[2];
const roomWalls: GarageParkingObstacle[] = [GARAGE_FLOOR_BOUNDS.minX - .08, GARAGE_FLOOR_BOUNDS.maxX + .08].map(x => ({
  x, z: (GARAGE_FLOOR_BOUNDS.minZ + wallZ + .16) / 2, yaw: 0, halfWidth: .08,
  halfLength: (wallZ + .16 - GARAGE_FLOOR_BOUNDS.minZ) / 2,
}));
const doorJambs: GarageParkingObstacle[] = GARAGE_BAY_DOORS.flatMap(bay => [-1, 1].map(side => ({
  x: bay.position[0] + side * (bay.width / 2 + .06), z: wallZ + .01,
  halfWidth: .06, halfLength: .10, yaw: 0,
})));

export function fitsGarage(x: number, z: number, yaw: number, car: CarFootprint, opening: (bay: number) => number,
  obstacles: readonly GarageParkingObstacle[] = GARAGE_PARKING_OBSTACLES) {
  const span = bodySpan(car, yaw);
  if (z - span.z < -6.16 || z + span.z > 17.85) return false;
  // Test the actual finite walls against the complete oriented body. A diagonal
  // car can cross a thin doorway even while its nose and tail extend beyond the
  // opening's X range on opposite sides of the wall. Keep a small body margin;
  // do not shrink the car or require its entire world-axis span to fit the bay.
  const overlaps = (prop: GarageParkingObstacle) =>
    garageFootprintsOverlap(x, z, yaw, car.width / 2 + .035, car.length / 2 + .035, prop);
  if (roomWalls.some(overlaps) || doorJambs.some(overlaps)) return false;
  // Computing the lintel bottom from its center and half-height can round
  // the same 3.10 m opening down by one ulp. Use one threshold for both parts.
  const headroom = car.height + .10 - 1e-9;
  if (garageDoorWallPanels.some(({ center, size }) => center[1] - size[1] / 2 < headroom && overlaps({
    x: center[0], z: center[2], halfWidth: size[0] / 2, halfLength: size[2] / 2, yaw: 0,
  }))) return false;
  // An insufficiently raised sheet remains a real obstruction only within its
  // own opening; the adjacent shutter's state cannot grant passage through it.
  if (GARAGE_BAY_DOORS.some((bay, index) => opening(index) * bay.height < headroom && overlaps({
    x: bay.position[0], z: wallZ, halfWidth: bay.width / 2, halfLength: .10, yaw: 0,
  }))) return false;
  return !obstacles.some(prop => garageFootprintsOverlap(x, z, yaw, car.width / 2, car.length / 2, prop));
}

export function approachBay(pose: GarageCarPose, car: CarFootprint): number {
  const span = bodySpan(car, pose.yaw);
  const distance = Math.abs(wallZ - pose.z) - span.z;
  if (distance > 3.1) return -1;
  // The nose can already be in the intended bay while the body center is still
  // beside its neighbor. Follow the projected driving line through the wall.
  const crossingX = Math.abs(Math.cos(pose.yaw)) > .35 ? pose.x + Math.tan(pose.yaw) * (wallZ - pose.z) : pose.x;
  return GARAGE_BAY_DOORS.findIndex(bay => Math.abs(bay.position[0] - crossingX) <= bay.width * .54);
}

export function rearClearOfBays(pose: GarageCarPose, car: CarFootprint) {
  return pose.z - bodySpan(car, pose.yaw).z > GARAGE_BAY_DOORS[0].position[2] + .26;
}

export function moveGarageCar(pose: GarageCarPose, car: CarFootprint, input: ParkingInput,
  delta: number, opening: (bay: number) => number,
  obstacles: readonly GarageParkingObstacle[] = GARAGE_PARKING_OBSTACLES) {
  // Cap time after a background pause, then substep steep steering commands to avoid tunnelling.
  let remaining = Math.max(0, Math.min(.10, delta));
  while (remaining > 1e-7) {
    const dt = Math.min(1 / 90, remaining);
    remaining -= dt;
    const target = input.brake ? 0 : input.throttle * (input.throttle < 0 ? 2.0 : 3.45);
    const rate = input.brake || target * pose.speed < 0 ? 7.0 : !target ? 2.4 : 2.8;
    const speed = pose.speed + Math.sign(target - pose.speed) * Math.min(Math.abs(target - pose.speed), rate * dt);
    const meters = (pose.speed + speed) * dt / 2;
    // Wheels steer to the driver’s right, screen-right in a +Z-facing chase shot.
    const turn = -meters * Math.tan(input.steer * .56) / (car.length * .58);
    const x = pose.x + Math.sin(pose.yaw + turn / 2) * meters;
    const z = pose.z + Math.cos(pose.yaw + turn / 2) * meters;
    if ((meters || turn) && !fitsGarage(x, z, pose.yaw + turn, car, opening, obstacles)) {
      pose.speed = 0;
      return;
    }
    pose.speed = speed;
    pose.x = x;
    pose.z = z;
    pose.yaw += turn;
  }
}
