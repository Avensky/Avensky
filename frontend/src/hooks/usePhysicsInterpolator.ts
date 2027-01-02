import { blendCrew, blendStroke } from "../net/smallCraftSnapshot";
import { useConnectionView, useMotionView } from "../store/session/networkViews";
// Render completed backend poses on a short timeline; never simulate forces here.
import { useCallback, useEffect, useRef } from "react";
import { blendCombatAim, blendYaw } from '../combat/turretPresentation';
import { Quaternion, Vector3 } from "three";
import { PresentationDelay } from "./presentationDelay";
import { ResourceFlags } from "../store/telemetry/resourceMasks";
import { useDebugViewStore } from "../store/presentation/debugViewStore";
import {
  snapshotEntity, useNetworkStore,
  type PhysicsSnapshot,
  type PhysicsEntitySnapshot,
  type WheelSnapshot,
} from "../store/session/networkStore";

// Three 60 Hz ticks provide a small buffer without the old 100 ms setting.
// Increase this single value if measured network jitter regularly empties it.
export const DEFAULT_INTERPOLATION_DELAY_MS = 50;
const MAX_HISTORY = 64;
const STALE_GAP_MS = 250;

// Optional additive backend fields keep this compatible with older store types.
export interface SnapshotTiming {
  tick?: number;
  simulation_time_s?: number;
  tick_dt_s?: number;
  received_at_ms?: number;
}

export interface InterpolatedWheelSnapshot extends WheelSnapshot {
  position: [number, number, number];
  rotation: [number, number, number, number];
}

export interface InterpolatedPhysicsSnapshot extends Omit<
  PhysicsEntitySnapshot,
  "position" | "rotation" | "wheels"
> {
  position: [number, number, number];
  rotation: [number, number, number, number];
  wheels?: InterpolatedWheelSnapshot[];
}

type TimedPose = { timeMs: number; pose: PhysicsEntitySnapshot };
type History = {
  frames: TimedPose[];
  lastTick?: number;
  respawns?: number;
  lastServerMs?: number;
  lastReceivedMs: number;
};

// A snapshot shared by several models gets one receipt timestamp, even when
// their effects run at slightly different times. Weak keys cannot retain games.
const receiptTimes = new WeakMap<object, number>();

function receiptTime(key: object, now: number) {
  const existing = receiptTimes.get(key);
  if (existing !== undefined) return existing;
  receiptTimes.set(key, now);
  return now;
}

function lerpVec3(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  // Arithmetic avoids allocating temporary Vector3 objects for every wheel.
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function slerpQuat(
  a: [number, number, number, number],
  b: [number, number, number, number],
  t: number,
): [number, number, number, number] {
  const result: [number, number, number, number] = [0, 0, 0, 1];
  Quaternion.slerpFlat(result, 0, a, 0, b, 0, t);
  return result;
}

function lerpNumber(a: number | undefined, b: number | undefined, t: number) {
  if (a === undefined) return b;
  if (b === undefined) return a;
  return a + (b - a) * t;
}

function interpolateWheels(
  previous: InterpolatedPhysicsSnapshot,
  current: InterpolatedPhysicsSnapshot,
  position: [number, number, number],
  rotation: [number, number, number, number],
  t: number,
): InterpolatedWheelSnapshot[] | undefined {
  const a = previous.wheels, b = current.wheels;
  if (!b || !a) return b;
  // Interpolate suspension travel relative to the chassis. In a rollover the
  // wheel must follow the body's arc, even between sparse network samples.
  const previousBody = new Vector3().fromArray(previous.position);
  const currentBody = new Vector3().fromArray(current.position);
  const displayBody = new Vector3().fromArray(position);
  const previousInverse = new Quaternion().fromArray(previous.rotation).invert();
  const currentInverse = new Quaternion().fromArray(current.rotation).invert();
  const displayRotation = new Quaternion().fromArray(rotation);
  const start = new Vector3(), end = new Vector3();
  const startRotation = new Quaternion(), endRotation = new Quaternion();
  return b.map((wheel,index) => {
    // Do not rotate a parked wheel around a moving tractor, including the
    // frame that changes between the independent and coupled poses.
    if ((current.parked_semi || previous.parked_semi) && /^r[lr][234]$/i.test(wheel.id)) return wheel;
    const prior = a[index];
    const prev = prior?.id === wheel.id ? prior : a.find(item=>item.id.toLowerCase()===wheel.id.toLowerCase());
    if (!prev) return wheel;
    start.fromArray(prev.position).sub(previousBody).applyQuaternion(previousInverse);
    end.fromArray(wheel.position).sub(currentBody).applyQuaternion(currentInverse);
    start.lerp(end,t).applyQuaternion(displayRotation).add(displayBody);
    startRotation.fromArray(prev.rotation).premultiply(previousInverse);
    endRotation.fromArray(wheel.rotation).premultiply(currentInverse);
    startRotation.slerp(endRotation,t).premultiply(displayRotation);
    return {
      ...wheel,
      position: start.toArray() as [number,number,number],
      rotation: startRotation.toArray() as [number,number,number,number],
      tire_contact: t<1 ? (prev.tire_contact && wheel.tire_contact ? prev.tire_contact.map((v,i)=>v+(wheel.tire_contact![i]-v)*t) as WheelSnapshot['tire_contact'] : null) : wheel.tire_contact,
      wheel_speed: lerpNumber(prev.wheel_speed, wheel.wheel_speed, t),
      steer_angle: lerpNumber(prev.steer_angle, wheel.steer_angle, t),
      // Contact is a discrete backend result, not a frontend collision test.
      grounded: t < 1 ? prev.grounded : wheel.grounded,
    };
  });
}

// Exported separately from React so cadence, loss and ordering can be tested.
export class PhysicsInterpolationBuffer {
  private readonly histories = new Map<string, History>();

  private readonly now: () => number;

  constructor(now = () => performance.now()) {
    this.now = now;
  }

  setSnapshot(
    id: string,
    pose: PhysicsEntitySnapshot,
    timing?: SnapshotTiming,
  ) {
    let history = this.histories.get(id);
    const prior=history?.frames.at(-1)?.pose;
    if (prior && (prior.room_id!==pose.room_id || prior.vehicle_id!==pose.vehicle_id)) history=undefined;
    const last = history?.frames[history.frames.length - 1];
    const tick = Number.isFinite(timing?.tick) ? timing?.tick : undefined;
    // Re-renders and late packets must not reset the clock or replay a pose.
    if (last?.pose === pose) return;
    if (
      tick !== undefined &&
      history?.lastTick !== undefined &&
      tick <= history.lastTick
    )
      return;

    // Socket receipt time is independent of when React commits this component.
    const receivedMs =
      timing?.received_at_ms ?? receiptTime(timing ?? pose, this.now());
    const dt = timing?.tick_dt_s;
    const serverMs = Number.isFinite(timing?.simulation_time_s)
      ? timing!.simulation_time_s! * 1000
      : tick !== undefined
        ? tick *
          (dt !== undefined && dt > 0 && Number.isFinite(dt) ? dt : 1 / 60) *
          1000
        : undefined;
    if (
      serverMs !== undefined &&
      history?.lastServerMs !== undefined &&
      serverMs <= history.lastServerMs
    )
      return;

    // A confirmed blink jumps on its first authoritative pose. Do not fly the
    // camera through the gap or interpolate the burst back toward the origin.
    const blink = Boolean((pose.resource_mask ?? 0) & ResourceFlags.BLINK_STRESS) &&
      !((prior?.resource_mask ?? 0) & ResourceFlags.BLINK_STRESS);
    // Safe respawn relocates the same entity. A teammate can revive it in place
    // without changing this authoritative total. Older packets may omit stats.
    const reported = pose.health?.stats?.respawns;
    const respawns = reported !== undefined && Number.isSafeInteger(reported) && reported >= 0
      ? Math.max(history?.respawns ?? 0, reported) : history?.respawns;
    const respawned = history?.respawns !== undefined && respawns !== undefined && respawns > history.respawns;
    if (!history || receivedMs - history.lastReceivedMs > STALE_GAP_MS || blink || respawned) {
      history = { frames: [], lastReceivedMs: receivedMs };
      this.histories.set(id, history);
    }

    let timeMs = receivedMs;
    const tail = history.frames.at(-1);
    if (tail && serverMs !== undefined && history.lastServerMs !== undefined) {
      // Preserve simulation spacing during short packet bursts, but follow a
      // slow-running world continuously instead of discarding the whole buffer
      // whenever wall and simulation time drift apart by 50 ms.
      const step = serverMs - history.lastServerMs;
      const expected = tail.timeMs + step;
      const correction = Math.max(-step * .4, Math.min(step * .4, (receivedMs - expected) * .25));
      timeMs = Math.max(tail.timeMs + .01, expected + correction, receivedMs - 12);
    }
    history.frames.push({ timeMs, pose });
    history.respawns = respawns;
    history.lastTick = tick;
    history.lastServerMs = serverMs;
    history.lastReceivedMs = receivedMs;
    if (history.frames.length > MAX_HISTORY) history.frames.shift();
  }

  getInterpolated(
    id: string,
    delayMs = DEFAULT_INTERPOLATION_DELAY_MS,
    nowMs = this.now(),
  ): InterpolatedPhysicsSnapshot | null {
    const history = this.histories.get(id);
    if (!history?.frames.length) return null;
    const targetMs = nowMs - Math.max(0, delayMs);
    const frames = history.frames;

    // Sampling does not consume history: the camera and models can read it in
    // either order. Appending already bounds history to MAX_HISTORY frames.
    // Most renders need one of the newest two intervals.
    let index = Math.max(0, frames.length - 2);
    while (index > 0 && frames[index].timeMs > targetMs) index--;
    const a = frames[index];
    if (targetMs <= a.timeMs || frames.length === 1) return a.pose;
    const b = frames[index + 1];
    // Buffer underrun holds the latest authoritative pose. No velocity
    // prediction, wheel height correction, or later snap-back is introduced.
    if (targetMs >= b.timeMs) return b.pose;
    const t = (targetMs - a.timeMs) / (b.timeMs - a.timeMs);
    let wheels: InterpolatedWheelSnapshot[] | undefined;
    const position = lerpVec3(a.pose.position, b.pose.position, t);
    const rotation = slerpQuat(a.pose.rotation, b.pose.rotation, t);
    return {
      ...b.pose,
      position, rotation,
      ...(a.pose.work_pose !== undefined && b.pose.work_pose !== undefined
        ? { work_pose: a.pose.work_pose + (b.pose.work_pose - a.pose.work_pose) * t } : {}),
      ...(a.pose.work_pose === 255 && b.pose.work_pose === 255 &&
          (a.pose.fork_transfer?.[2] === "moving") === (b.pose.fork_transfer?.[2] === "moving") &&
          a.pose.bed_load !== undefined && b.pose.bed_load !== undefined
        ? { bed_load: a.pose.bed_load + (b.pose.bed_load - a.pose.bed_load) * t } : {}),
      ...(a.pose.paddle_stroke && b.pose.paddle_stroke ? { paddle_stroke: blendStroke(a.pose.paddle_stroke, b.pose.paddle_stroke, t) } : {}),
      ...(a.pose.paddle_crew && b.pose.paddle_crew ? { paddle_crew: blendCrew(a.pose.paddle_crew, b.pose.paddle_crew, t) } : {}),
      ...(a.pose.trailer && b.pose.trailer ? {trailer:lerpVec3(a.pose.trailer,b.pose.trailer,t)} : {}),
      combat: blendCombatAim(a.pose.combat,b.pose.combat,t),
      guard: a.pose.guard?.panel_yaw !== undefined && b.pose.guard?.panel_yaw !== undefined
        ? {...b.pose.guard, panel_yaw:blendYaw(a.pose.guard.panel_yaw,b.pose.guard.panel_yaw,t)}
        : b.pose.guard,
      // Batched exteriors and aim markers read only the chassis. The local rig
      // and wheel debugger still share a fully interpolated set when requested.
      get wheels() { return wheels ??= interpolateWheels(a.pose, b.pose, position, rotation, t); },
    };
  }

  clearVehicle(id: string) {
    this.histories.delete(id);
  }
  clearAll() {
    this.histories.clear();
  }
}

export function usePhysicsInterpolator(
  delayMs = DEFAULT_INTERPOLATION_DELAY_MS,
) {
  const bufferRef = useRef<PhysicsInterpolationBuffer | null>(null);
  // React recognizes this explicit null guard as one-time ref initialization.
  if (bufferRef.current === null) {
    bufferRef.current = new PhysicsInterpolationBuffer();
  }
  const setSnapshot = useCallback(
    (id: string, pose: PhysicsEntitySnapshot, timing?: SnapshotTiming) => {
      bufferRef.current!.setSnapshot(id, pose, timing);
    },
    [],
  );
  const setSnapshots = useCallback(
    (poses: PhysicsEntitySnapshot[], timing?: SnapshotTiming) => {
      for (const pose of poses)
        bufferRef.current!.setSnapshot(pose.id, pose, timing);
    },
    [],
  );
  const getInterpolated = useCallback(
    (id: string) => bufferRef.current!.getInterpolated(id, delayMs),
    [delayMs],
  );
  const clearVehicle = useCallback(
    (id: string) => bufferRef.current!.clearVehicle(id),
    [],
  );
  const clearAll = useCallback(() => bufferRef.current!.clearAll(), []);
  return { setSnapshot, setSnapshots, getInterpolated, clearVehicle, clearAll };
}

// One live subscription feeds one shared history for every vehicle and camera.
// React effects retain it; no network subscription is created during render.
const vehicleBuffer = new PhysicsInterpolationBuffer();
const presentationDelay=new PresentationDelay();
let frameDelay=DEFAULT_INTERPOLATION_DELAY_MS;
let consumers = 0;
let unsubscribeNetwork: (() => void) | null = null;
let blockedSnapshot: PhysicsSnapshot | null = null;
let lastSnapshot: PhysicsSnapshot | null = null;
let knownIds = new Set<string>();
let renderTimeMs: number | null = null;
const framePoses = new Map<string, InterpolatedPhysicsSnapshot | null>();

// Cameras calls this at priority -100, before camera (-1) and model (0) reads.
// A single timestamp and cached result keep their world transforms together.
export function beginVehicleRenderFrame(nowMs = performance.now()) {
  renderTimeMs = nowMs;
  frameDelay=presentationDelay.sample(nowMs);
  framePoses.clear();
}

/** Use the same buffered simulation time for the water, hulls and camera. */
export function vehiclePresentationSeconds(snapshot: PhysicsSnapshot | null | undefined) {
  if (!snapshot) return 0;
  const seconds = snapshot.simulation_time_s ?? snapshot.tick * (snapshot.tick_dt_s ?? 1 / 60);
  if (snapshot.received_at_ms === undefined || !useDebugViewStore.getState().interpolationEnabled) return seconds;
  const age = Math.max(0, (renderTimeMs ?? performance.now()) - snapshot.received_at_ms);
  return Math.max(0, seconds - Math.max(0, frameDelay - age) / 1000);
}

export function releaseVehicleRenderFrameClock() {
  renderTimeMs = null;
  framePoses.clear();
}

function clearVehicleHistory() {
  vehicleBuffer.clearAll();
  presentationDelay.reset();
  knownIds.clear();
  framePoses.clear();
}

function ingestVehicles() {
  const { connected, snapshot } = useNetworkStore.getState();
  if (!connected) {
    blockedSnapshot = snapshot;
    lastSnapshot = null;
    clearVehicleHistory();
    return;
  }
  if (!snapshot) {
    lastSnapshot = null;
    clearVehicleHistory();
    return;
  }
  if (snapshot === blockedSnapshot || snapshot === lastSnapshot) return;
  const before = lastSnapshot?.match_state, after = snapshot.match_state;
  if (after?.phase === "running" && (before?.phase !== "running" || before.match_id !== after.match_id)) {
    clearVehicleHistory();
  }
  presentationDelay.receipt(snapshot.received_at_ms??performance.now());
  lastSnapshot = snapshot;
  const nextIds = new Set<string>();
  for (const entity of snapshot.entities) {
    nextIds.add(entity.id);
    vehicleBuffer.setSnapshot(entity.id, entity, snapshot);
  }
  for (const id of knownIds)
    if (!nextIds.has(id)) vehicleBuffer.clearVehicle(id);
  knownIds = nextIds;
  framePoses.clear();
}

function retainVehicleTimeline() {
  if (consumers++ === 0) {
    const state = useNetworkStore.getState();
    blockedSnapshot = state.connected ? null : state.snapshot;
    lastSnapshot = null;
    unsubscribeNetwork = useMotionView.subscribe(ingestVehicles);
    ingestVehicles();
  }
  return () => {
    if (--consumers === 0) {
      unsubscribeNetwork?.();
      unsubscribeNetwork = null;
      blockedSnapshot = lastSnapshot = null;
      clearVehicleHistory();
      releaseVehicleRenderFrameClock();
    }
  };
}

function framePose(requestedId:string,delayMs=frameDelay):InterpolatedPhysicsSnapshot|null {
  const state = useNetworkStore.getState();
  if (
    !state.connected ||
    state.snapshot === blockedSnapshot
  )
    return null;
  // GLB, collider and geometry poses share the selected timeline and camera.
  // Force/ray diagnostics remain raw backend results; OFF exposes raw poses.
  const raw = !useDebugViewStore.getState().interpolationEnabled;
  const key = (raw ? "raw:" : "") + delayMs + ":" + requestedId;
  if (renderTimeMs !== null && framePoses.has(key))
    return framePoses.get(key)!;
  const pose = raw
    ? (snapshotEntity(state.snapshot, requestedId) ?? null)
    : vehicleBuffer.getInterpolated(
        requestedId,
        delayMs,
        renderTimeMs ?? performance.now(),
      );
  if (renderTimeMs !== null) framePoses.set(key, pose);
  return pose;
}

/** Instanced fleet draws share the very same frame pose as markers and weapons. */
export function useFleetPoseReader(){
  useEffect(retainVehicleTimeline,[]);
  return framePose;
}

export function useVehiclePhysicsInterpolator(
  entityId?: string,
  delayMs?: number,
) {
  const playerId = useConnectionView(state => state.playerId);
  const id = entityId ?? playerId;
  useEffect(retainVehicleTimeline, []);

  const getInterpolated=useCallback((requestedId:string)=>requestedId===id ? framePose(id,delayMs) : null,[id,delayMs]);

  const setSnapshot = useCallback(
    (entity: string, pose: PhysicsEntitySnapshot, timing?: SnapshotTiming) => {
      vehicleBuffer.setSnapshot(entity, pose, timing);
      framePoses.clear();
    },
    [],
  );
  const setSnapshots = useCallback(
    (poses: PhysicsEntitySnapshot[], timing?: SnapshotTiming) => {
      for (const pose of poses)
        vehicleBuffer.setSnapshot(pose.id, pose, timing);
      framePoses.clear();
    },
    [],
  );
  const clearVehicle = useCallback((entity: string) => {
    vehicleBuffer.clearVehicle(entity);
    framePoses.clear();
  }, []);
  const clearAll = useCallback(() => clearVehicleHistory(), []);
  return { setSnapshot, setSnapshots, getInterpolated, clearVehicle, clearAll };
}
