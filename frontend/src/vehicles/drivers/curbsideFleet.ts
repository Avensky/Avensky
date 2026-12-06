import { Group, Matrix4, Object3D, Sphere, Vector3, type Camera } from "three";
import type { RideShareParty } from "../../store/missions/dispatchModel";
import { createCharacterBatch, createDriverPalette, updateDriverPalette } from "./driverBatch.ts";
import { createWalkingDriverGeometries } from "./driverGeometry.ts";
import { visibleInCharacterViews } from "./driverVisibility.ts";
import { passengerAppearance } from "./rideSharePassengers.ts";
import { createVehicleViewFrames } from "./vehicleViewFrames.ts";

type Point = RideShareParty["positions"][number];
const HIP = .894;
const empty: readonly RideShareParty[] = [];

function createMember(id: string, index: number) {
  const appearance = passengerAppearance(id, index), palette = createDriverPalette();
  updateDriverPalette(palette, appearance);
  return { appearance, palette, visible: false };
}
type Party = { state: RideShareParty; started: number; members: ReturnType<typeof createMember>[] };
function clockProgress(party: Party, now: number) {
  return Math.max(0, Math.min(1, (now - party.started) / (party.state.duration_s ?? 1)));
}
function sameWalk(before: RideShareParty, after: RideShareParty) {
  if (before.phase !== after.phase || before.driver !== after.driver || !before.doors || !after.doors) return false;
  // A client can miss the brief reserved state if a moving car interrupts a
  // pickup and the driver stops again. A new captured door starts a new walk.
  const doors = after.doors;
  return before.doors.length === doors.length && before.doors.every((p, i) =>
    p[0] === doors[i][0] && p[1] === doors[i][1] && p[2] === doors[i][2]);
}
function distance(a: Point, b: Point) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
type Gait = { yaw: number; swing: number };
function sampleWalk(state: RideShareParty, index: number, clock: number, feet: Vector3, gait: Gait) {
  const curb = state.positions[index], door = state.doors![index];
  const boarding = state.phase === "boarding";
  const from = boarding ? curb : door, to = boarding ? door : curb, via = state.via?.[index] ?? from;
  // The first person starts immediately and the last finishes at the server's
  // handoff. A new observer reconstructs the walk from the same group clock.
  const count = state.positions.length;
  const stagger = count > 1 ? .24 : 0;
  const start = count > 1 ? index * stagger / (count - 1) : 0;
  const progress = Math.min(1, Math.max(0, (clock - start) / (1 - stagger)));
  const first = distance(from, via), second = distance(via, to);
  const travel = (first + second) * progress;
  const onFirst = first > .001 && travel < first;
  const a = onFirst ? from : via, b = onFirst ? via : to, length = onFirst ? first : second;
  const t = length > .001 ? (onFirst ? travel : travel - first) / length : 1;
  feet.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
  gait.yaw = progress > 0 && length > .001 ? Math.atan2(b[0] - a[0], b[2] - a[2]) : state.yaw ?? 0;
  const envelope = Math.min(1, progress * 12, (1 - progress) * 12);
  gait.swing = Math.sin(travel * 5.5 + index) * envelope;
  // One doorway can serve several seats. Riders enter or emerge in order
  // instead of standing inside one another while the rest of the group walks.
  return boarding ? progress < 1 || index === count - 1 : progress > 0 || index === 0;
}
function walkingBatch(capacity: number) {
  return createCharacterBatch(createWalkingDriverGeometries(), capacity, "curbside-passengers-lod3", ["leg", "arm", "hand"]);
}

/** World positions remain authoritative, including the stop height and parked
 * door/bumper points. Only travel between snapshots and the gait are local. */
export function createCurbsideFleet() {
  const root = new Group();
  root.name = "curbside-passengers";
  let capacity = 32, batch = walkingBatch(capacity);
  root.add(batch.root);
  const prepareViews = createVehicleViewFrames(), sphere = new Sphere(new Vector3(), .92), eye = new Vector3();
  const gait = { yaw: 0, swing: 0 };
  const hip = new Object3D(), joint = new Object3D(), jointWorld = new Matrix4();
  let groups = new Map<string, Party>(), snapshot: readonly RideShareParty[] = empty, nextVisibility = 0;
  let animating = false;
  function sync(next: readonly RideShareParty[], now: number) {
    const needed = next.reduce((n, p) => n + p.positions.length, 0);
    if (needed > capacity) {
      batch.dispose();
      capacity = 2 ** Math.ceil(Math.log2(needed));
      batch = walkingBatch(capacity);
      root.add(batch.root);
    }
    const updated = new Map<string, Party>();
    for (const state of next) {
      const last = groups.get(state.id);
      const members = last?.members.length === state.positions.length ? last.members
        : state.positions.map((_, i) => createMember(state.id, i));
      const progress = last && sameWalk(last.state, state) ? Math.max(state.progress ?? 0, clockProgress(last, now)) : state.progress ?? 0;
      updated.set(state.id, { state, members, started: now - progress * (state.duration_s ?? 1) });
    }
    groups = updated;
    snapshot = next;
    nextVisibility = now;
  }
  return {
    root,
    get batches() { return batch.batches; },
    update(parties: readonly RideShareParty[] | undefined, camera: Camera, height: number, now: number, lowDetail: boolean) {
      const next = parties ?? empty;
      if (next !== snapshot) sync(next, now);
      const checkVisibility = now >= nextVisibility;
      if (!checkVisibility && !animating) return;
      animating = false;
      const views = checkVisibility ? prepareViews(camera, height) : undefined;
      if (checkVisibility) nextVisibility = now + .10;
      batch.begin();
      for (const party of groups.values()) {
        const { state, members } = party;
        const walking = state.phase === "boarding" || state.phase === "alighting";
        const clock = walking ? clockProgress(party, now) : 0;
        for (let i = 0; i < members.length; i++) {
          const member = members[i];
          if (!views && !member.visible) continue;
          const curb = state.positions[i];
          let yaw = state.yaw ?? 0, swing = 0;
          hip.position.fromArray(curb);
          if (walking) {
            if (!sampleWalk(state, i, clock, hip.position, gait)) continue;
            yaw = gait.yaw;
            swing = gait.swing;
          }
          hip.position.y += HIP + .025 * Math.abs(swing);
          if (views) {
            sphere.center.copy(hip.position);
            member.visible = visibleInCharacterViews(views, sphere, eye, 1.7, member.visible, lowDetail);
          }
          if (!member.visible) continue;
          if (walking && clock < 1) animating = true;
          const { palette, appearance } = member;
          hip.rotation.y = yaw;
          hip.updateMatrix();
          batch.write("skin", hip.matrix, palette.skin);
          batch.write(appearance.body, hip.matrix, palette.top);
          batch.write("bottom", hip.matrix, palette.bottom);
          batch.write(appearance.hairStyle === "long" ? "longHair" : "shortHair", hip.matrix, palette.hair);
          const shoulder = appearance.body === "male" ? .196 : .157;
          for (let side = -1; side <= 1; side += 2) {
            joint.position.set(.091 * side, 0, 0);
            joint.rotation.set(swing * side * .45, 0, 0);
            joint.updateMatrix();
            batch.write("leg", jointWorld.multiplyMatrices(hip.matrix, joint.matrix), palette.bottom);
            joint.position.set(shoulder * side, .425, -.03);
            joint.rotation.set(-swing * side * .34, 0, side * .10);
            joint.updateMatrix();
            jointWorld.multiplyMatrices(hip.matrix, joint.matrix);
            batch.write("arm", jointWorld, palette.top);
            batch.write("hand", jointWorld, palette.skin);
          }
        }
      }
      batch.end();
    },
    dispose() { batch.dispose(); root.removeFromParent(); groups.clear(); },
  };
}
