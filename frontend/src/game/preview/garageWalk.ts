import {
  GARAGE_FLOOR_BOUNDS as floor, garageParkingObstacles,
  type GarageParkingObstacle, type GarageRoomLayout,
} from "./garageServiceLayout.ts";

import type { GarageMenuStation, garageWalkLandmarks } from "./garageMenuLandmarks.ts";

export type GarageReach = GarageMenuStation | "drive" | null;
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
    x: 0, z: 0, yaw, owner, elevation: .32, returnToCar: false,
    forward: 0, right: 0, moving: false, running: false, distance: 0, near: -1,
    obstacles: [] as readonly GarageParkingObstacle[],
    enterRoom(obstacles: readonly GarageParkingObstacle[], car: WalkPose, width: number) {
      if (this.returnToCar) {
        const side = width / 2 + .65;
        this.x = car.x + Math.cos(car.yaw) * side;
        this.z = car.z - Math.sin(car.yaw) * side;
        this.yaw = car.yaw;
        this.returnToCar = false;
      }
      this.obstacles = obstacles;
      advanceGarageWalk(this, 0, 0, obstacles);
    },
    leaveRoom(driving: boolean) {
      this.stop();
      if (driving) this.returnToCar = true;
    },
    stop() {
      this.moving = this.running = false;
      this.forward = this.right = 0;
    },
    turn(radians: number, tilt = 0) {
      if (!Number.isFinite(radians) || !Number.isFinite(tilt)) return;
      const next = this.yaw + radians;
      this.yaw = Math.atan2(Math.sin(next), Math.cos(next));
      this.elevation = clamp(this.elevation + tilt, .12, .92);
    },
    approach(station: number) {
      if (this.near === station) return false;
      this.near = station;
      return station >= 0;
    },
    step(x: number, y: number, delta: number, obstacles: readonly GarageParkingObstacle[], sprint = false) {
      // The rig faces local +Z. A right step is local -X as seen from behind.
      // Neither wall slides nor a shortened camera boom can change facing.
      const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
      const length = Math.hypot(x, y);
      if (!length || !Number.isFinite(length) || !Number.isFinite(delta)) return this.stop();
      const forward = Math.max(0, -y / length);
      const speed = sprint ? 2.25 + 1.30 * forward : 1.10 + .43 * forward;
      const step = speed * clamp(delta, 0, .085) / Math.max(1, length);
      const dx = (-cos * x - sin * y) * step;
      const dz = (sin * x - cos * y) * step;
      const beforeX = this.x, beforeZ = this.z;
      const moved = advanceGarageWalk(this, dx, dz, obstacles);
      const mx = this.x - beforeX, mz = this.z - beforeZ;
      const travel = Math.hypot(mx, mz);
      if (moved <= .0001 || travel <= .0001) return this.stop();
      this.moving = true;
      this.running = sprint;
      this.distance += moved;
      this.forward = (sin * mx + cos * mz) / travel;
      this.right = (-cos * mx + sin * mz) / travel;
    },
  };
}
export type GarageWalker = ReturnType<typeof newGarageWalker>;


// Measure from the shell, not its origin. The interaction point remains
// reachable from either side of a long pickup, including after parking.
const stationIds = ["enter_world", "vehicle", "wardrobe", "world_editor"] as const;
export function nearbyGarageAction(actor: WalkPose, landmarks: ReturnType<typeof garageWalkLandmarks>,
  car: WalkPose, size: {width:number; length:number}): GarageReach {
  const dx = actor.x - car.x, dz = actor.z - car.z;
  const c = Math.cos(car.yaw), s = Math.sin(car.yaw);
  const edge = Math.hypot(Math.max(0, Math.abs(dx*c - dz*s) - size.width/2),
    Math.max(0, Math.abs(dx*s + dz*c) - size.length/2));
  let action: GarageReach = edge < 1.15 ? "drive" : null;
  let best = action ? edge + .65 : 1.85;
  for (const id of stationIds) {
    const target = landmarks[id];
    const distance = Math.hypot(actor.x - target[0], actor.z - target[2]);
    if (distance < best) { best = distance; action = id; }
  }
  return action;
}

// Stop the follow camera before an angled car or piece of furniture crosses
// the sightline. Narrowing the boom preserves heading when backing into walls.
export function garageSightline(origin: WalkPose, x: number, z: number, length: number,
  obstacles: readonly GarageParkingObstacle[]) {
  if (x) length = Math.min(length, ((x > 0 ? floor.maxX - .13 : floor.minX + .13) - origin.x) / x);
  if (z) length = Math.min(length, ((z > 0 ? floor.maxZ - .22 : floor.minZ + .13) - origin.z) / z);
  for (const box of obstacles) {
    const dx = origin.x - box.x, dz = origin.z - box.z;
    const c = Math.cos(box.yaw), s = Math.sin(box.yaw);
    const u = dx*c - dz*s, v = dx*s + dz*c;
    const du = x*c - z*s, dv = x*s + z*c;
    const w = box.halfWidth + .09, l = box.halfLength + .09;
    if (Math.abs(du)<1e-7 && Math.abs(u)>w || Math.abs(dv)<1e-7 && Math.abs(v)>l) continue;
    const a = (-w-u)/(du || 1e-12), b = (w-u)/(du || 1e-12);
    const d = (-l-v)/(dv || 1e-12), e = (l-v)/(dv || 1e-12);
    const entry = Math.max(Math.min(a,b), Math.min(d,e));
    if (entry > 0 && entry < length && Math.min(Math.max(a,b), Math.max(d,e)) >= entry) length = entry;
  }
  return Math.max(.12, length);
}
