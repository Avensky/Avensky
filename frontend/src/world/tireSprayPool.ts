import { runoffDepth, type Runoff } from "./roadWater.ts";
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Quaternion, Vector3 } from "three";
import type { PhysicsEntitySnapshot, WheelSnapshot } from "../store/session/networkStore.ts";
import { vehicleSystems } from "../vehicles/vehicleSystems.ts";

const lifetime = .46;
const rate = 30;
const makeAttribute = (size: number, count: number) =>
  new BufferAttribute(new Float32Array(count * size), size).setUsage(DynamicDrawUsage);

// A skid contact has already passed the server confirmation window.
// Require excess tread speed too, so a lateral slide or brake lock is insufficient.
function spinSpeed(wheel: WheelSnapshot, speed: number) {
  if (!wheel.grounded || !wheel.tire_contact || !(wheel.tire_contact[6] > 0)) return 0;
  const excess = Math.abs(wheel.wheel_speed ?? 0) * (wheel.radius ?? 0) - Math.abs(speed);
  return Number.isFinite(excess) && excess > 5 ? excess : 0;
}

export function spinning(pose: PhysicsEntitySnapshot) {
  return pose.wheels?.some(w => spinSpeed(w, pose.speed) > 0) ?? false;
}

export function sprayCandidates(entities: PhysicsEntitySnapshot[], eye: Vector3, limit: number) {
  const nearby: { id: string; distance: number }[] = [];
  for (const entity of entities) {
    if (!entity.vehicle_id || vehicleSystems(entity.vehicle_id) !== "road" ||
        entity.health?.defeated || !entity.wheels?.length || (entity.speed <= 2 && !spinning(entity))) continue;
    const [x, y, z] = entity.position;
    const distance = (eye.x - x) ** 2 + (eye.y - y) ** 2 + (eye.z - z) ** 2;
    if (distance > 55 ** 2 || (nearby.length === limit && distance >= nearby[limit - 1].distance)) continue;
    let i = nearby.length;
    while (i && nearby[i - 1].distance > distance) i--;
    nearby.splice(i, 0, { id: entity.id, distance });
    if (nearby.length > limit) nearby.pop();
  }
  return nearby;
}

/** Record world-space births so the old plume stays behind when a car turns,
 * leaves the road or teleports. Only new emissions upload data to the GPU. */
export class TireSprayPool extends BufferGeometry {
  readonly carLimit: number;
  readonly perWheel: number;
  private readonly rotation = new Quaternion();
  private readonly up = new Vector3();
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly point = new Vector3();
  private readonly chassis = new Vector3();
  private seed = 3817;
  private cursor = 0;
  private sampleTime = -Infinity;
  private interval = 0;
  private readonly burn = new Map<string, { start: number; last: number }>();
  private room: number | null = null;
  private lastBirth = -Infinity;

  constructor(fast: boolean) {
    super();
    this.carLimit = fast ? 4 : 8;
    this.perWheel = fast ? 5 : 9;
    const count = this.carLimit * 4 * this.perWheel * 16;
    this.setAttribute("position", makeAttribute(3, count));
    this.setAttribute("velocity", makeAttribute(3, count));
    this.setAttribute("birth", makeAttribute(2, count));
    this.setDrawRange(0, 0);
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  beginSample(room: number | null, now: number) {
    if (room !== this.room || now < this.sampleTime || now - this.sampleTime > lifetime) {
      this.burn.clear();
      this.room = room;
      this.lastBirth = this.sampleTime = -Infinity;
      this.cursor = 0;
      this.setDrawRange(0, 0);
    }
    if (now - this.sampleTime < 1 / rate - 1e-6) return false;
    for (const [key, sample] of this.burn) {
      if (sample.last !== this.sampleTime || now - sample.last > .1) this.burn.delete(key);
    }
    this.interval = Math.min(1 / 15, now - this.sampleTime);
    this.sampleTime = now;
    return true;
  }

  active(now: number) {
    return now - this.lastBirth < lifetime;
  }

  emit(pose: PhysicsEntitySnapshot, wetness: number, windX: number, windZ: number, fall: Runoff = null) {
    const speed = Math.min(1, (pose.speed - 2) / 19);
    if (!pose.wheels || pose.health?.defeated) return;
    const { rotation, up, forward, right, point, chassis } = this;
    rotation.fromArray(pose.rotation);
    chassis.fromArray(pose.position);
    up.set(0, 1, 0).applyQuaternion(rotation);
    forward.set(0, 0, pose.gear < 0 ? -1 : 1).applyQuaternion(rotation);
    right.set(1, 0, 0).applyQuaternion(rotation);
    const { position, velocity, birth } = this.attributes;
    const start = this.cursor;
    for (const wheel of pose.wheels) {
      if (!wheel.grounded) continue;
      // Ordinary rolling snapshots omit skid contacts. Reconstruct the patch
      // along the suspension axis from the interpolated hub and tire radius.
      if (wheel.tire_contact) point.fromArray(wheel.tire_contact);
      else if (wheel.radius && wheel.radius > 0) point.fromArray(wheel.position).addScaledVector(up, -wheel.radius);
      else continue;
      const water = Math.max(wetness, runoffDepth(fall, point.x, point.y, point.z));
      const smoke = water <= .01;
      let strength = water * speed;
      if (smoke) {
        const spin = spinSpeed(wheel, pose.speed);
        if (!spin) continue;
        const key = JSON.stringify([pose.id,pose.vehicle_id,pose.health?.stats?.respawns,wheel.id]);
        const sample = this.burn.get(key);
        if (!sample) {
          this.burn.set(key,{ start: this.sampleTime, last: this.sampleTime });
          continue;
        }
        sample.last = this.sampleTime;
        if (sample.last - sample.start < .18) continue;
        // Negative strength distinguishes smoke in the shared particle draw.
        strength = -Math.min(1,(spin-4)/12);
      } else if (speed <= 0) continue;
      const side = point.dot(right) < chassis.dot(right) ? -1 : 1;
      const trailing = point.dot(forward) < chassis.dot(forward);
      if (!smoke && !trailing) strength *= .5;
      for (let i = 0; i < this.perWheel; i++) {
        const slot = this.cursor++ % position.count;
        const spread = side * (smoke ? .2 + this.random() * .7 : (.35 + this.random() * 2.2) * speed);
        const kick = (.4 + this.random() * 2.5) * (smoke ? .55 : speed);
        const lift = smoke ? .85 + this.random() * 1.4 : 1.2 + this.random() * 2.9 * speed;
        const drift = .12 + this.random() * .24;
        // Spread births over the last fraction of a wheel path. A single
        // cluster per frame looks like round, disconnected puffs at speed.
        const age = i * this.interval / this.perWheel;
        const travel = Math.min(pose.speed, 55) * age;
        position.setXYZ(slot, point.x - forward.x * travel,
          point.y + .05 - forward.y * travel, point.z - forward.z * travel);
        velocity.setXYZ(slot,
          right.x * spread - forward.x * kick + drift * windX,
          right.y * spread - forward.y * kick + lift,
          right.z * spread - forward.z * kick + drift * windZ);
        birth.setXY(slot, this.sampleTime - age, strength);
      }
    }
    if (start !== this.cursor) {
      this.lastBirth = this.sampleTime;
      this.setDrawRange(0, Math.min(this.cursor, position.count));
      position.needsUpdate = velocity.needsUpdate = birth.needsUpdate = true;
    }
  }
}
