import {
  GARAGE_FLOOR_BOUNDS as floor, garageParkingObstacles,
  type GarageParkingObstacle, type GarageRoomLayout,
} from "./garageServiceLayout.ts";

export type WalkPose = { x: number; z: number; yaw: number };
const radius = .28;
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(n, high));

export function garageWalkObstacles(layout: GarageRoomLayout, carPose: WalkPose,
  carSize: { width: number; length: number }): readonly GarageParkingObstacle[] {
  // The renderer updates the pose and the measured car size in place.
  return [...garageParkingObstacles(layout), {
    get x() { return carPose.x; },
    get z() { return carPose.z; },
    get yaw() { return carPose.yaw; },
    get halfWidth() { return carSize.width / 2; },
    get halfLength() { return carSize.length / 2; },
  }];
}

function resolve(p: WalkPose, obstacles: readonly GarageParkingObstacle[]) {
  // Push along the nearest local face so an angled fender permits sliding.
  for (let pass = 0; pass < 6; pass++) {
    p.x = clamp(p.x, floor.minX + radius, floor.maxX - radius);
    p.z = clamp(p.z, floor.minZ + radius, floor.maxZ - radius - .12);
    let clear = true;
    for (const box of obstacles) {
      const dx = p.x - box.x, dz = p.z - box.z;
      const c = Math.cos(box.yaw), s = Math.sin(box.yaw);
      const x = dx * c - dz * s, z = dx * s + dz * c;
      const u = box.halfWidth + radius - Math.abs(x);
      const v = box.halfLength + radius - Math.abs(z);
      if (u <= 0 || v <= 0) continue;
      clear = false;
      const pushX = u <= v ? (x < 0 ? -1 : 1) * (u + 1e-6) : 0;
      const pushZ = u > v ? (z < 0 ? -1 : 1) * (v + 1e-6) : 0;
      p.x += pushX * c + pushZ * s;
      p.z += -pushX * s + pushZ * c;
    }
    if (clear) return true;
  }
  return false;
}

export function advanceGarageWalk(pose: WalkPose, deltaX: number, deltaZ: number,
  obstacles: readonly GarageParkingObstacle[]): number {
  const length = Math.hypot(deltaX, deltaZ);
  if (!Number.isFinite(length)) return 0;
  const next = { x: pose.x, z: pose.z, yaw: pose.yaw };
  // A new vehicle or a moved prop can cover the saved position. This is
  // separation, not a footstep. Keep the gait stationary during correction.
  if (!resolve(next, obstacles)) {
    next.x = next.z = 0;
    if (!resolve(next, obstacles)) return 0;
  }
  pose.x = next.x;
  pose.z = next.z;
  if (!length) return 0;
  const travel = Math.min(length, 24);
  const count = Math.ceil(travel / .06);
  const dx = deltaX / length * travel / count, dz = deltaZ / length * travel / count;
  let walked = 0;
  for (let i = 0; i < count; i++) {
    next.x = pose.x + dx;
    next.z = pose.z + dz;
    if (!resolve(next, obstacles)) break;
    const step = Math.hypot(next.x - pose.x, next.z - pose.z);
    if (step < 1e-8) break;
    walked += step;
    pose.x = next.x;
    pose.z = next.z;
  }
  return walked;
}

// A walk belongs to one character. The camera, pose mixer and input hook share
// this controller, so following the actor does not re-render the menu each frame.
export function newGarageWalker(yaw: number, owner: string) {
  return {
    x: 0, z: 0, yaw, owner, heading: 2.94, following: false, moving: false, distance: 0, near: -1,
    stop(facing?: number) {
      this.moving = false;
      if (facing !== undefined) this.yaw = facing;
    },
    approach(station: number) {
      if (this.near === station) return false;
      this.near = station;
      return station >= 0;
    },
    step(x: number, y: number, forward: { x: number; z: number }, orbitYaw: number, delta: number,
      obstacles: readonly GarageParkingObstacle[]) {
      if (!this.following) {
        this.heading = Math.atan2(-forward.x, -forward.z) + orbitYaw;
        this.following = true;
      }
      const dt = Math.min(.085, delta), step = 1.53 * dt;
      const dx = (-forward.z * x - forward.x * y) * step;
      const dz = (forward.x * x - forward.z * y) * step;
      const beforeX = this.x, beforeZ = this.z;
      const moved = advanceGarageWalk(this, dx, dz, obstacles);
      this.moving = moved > .0001;
      this.distance += moved;
      if (this.moving) {
        const turn = Math.atan2(this.x - beforeX, this.z - beforeZ) - this.yaw;
        this.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-17 * dt));
      }
    },
  };
}
export type GarageWalker = ReturnType<typeof newGarageWalker>;
