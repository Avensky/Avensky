import type { Object3D } from "three";
import { measureHubGait } from "../hub/measureHubGait";
import { fitRunning } from "../hub/fitRunning";
import { gaitCycleDistance, gaitPhase, sampleGaitFoot, sampleHubGait, type GaitRig } from "../hub/hubGait";
import type { Emote } from "./garageEmotes";
import type { RosterEmotePlayback } from "./rosterEmotePlayback";

// A single action per pace and compass direction. Only requested clips are
// fitted, while the mixer is unweighted and sees the real rest skeleton.
const octant = Math.PI / 4;
const requests: Emote[] = Array.from({length: 16}, (_, i) => {
  const pace = i >= 8 ? "run" : "walk";
  return {id: "garage-free-" + pace + (i%8 ? "-" + i%8 : ""), name: pace, duration: 1, keys: []};
});
type Cycle = { stride: number; emote: Emote };
const cycles = new WeakMap<Object3D, {rig: GaitRig; clips: Cycle[]}>();

// The rig faces +Z, so a right step travels toward -X. Keep the torso
// facing the camera heading, with a short opening step and a closing step.
function directionalStep(phase: number, rig: GaitRig, running: boolean, x: number, z: number, stride: number) {
  const pace = running ? "run" : "brisk";
  const pose = sampleHubGait(phase, "backWalk", rig);
  const lateral = Math.abs(x), scale = rig.scale;
  // Peak difference in shoe travel for each contact curve is 0.5 / 0.405
  // cycles. Allow a shoe width between the ankles on the closing step.
  const width = rig.feet.l.ankle[0] - rig.feet.r.ankle[0];
  const spread = Math.max(0, .15 * scale + lateral * stride * (running ? .405 : .5)
    - width * (pose.stance ?? 1)) / 2;
  const angle = phase * 2 * Math.PI;
  const sway = Math.sin(angle) * .014 * scale;
  let rise = scale * (running ? -.072 : -.026) - .017 * Math.sin(angle * 2);
  for (const side of ["l", "r"] as const) {
    const sign = side === "l" ? 1 : -1;
    const limb = rig.feet[side];
    const step = sampleGaitFoot(phase + (side === "l" ? 0 : .5), pace, stride / gaitCycleDistance(pace));
    const pitch = step.pitch * z * .65;
    const pivot = pitch > 0 ? limb.toe : limb.heel;
    const lift = step.lift * .75 + pivot[1] * (1 - Math.cos(pitch)) + pivot[2] * Math.sin(pitch);
    const across = x * step.forward + sign * spread;
    const forward = z * step.forward + limb.hip[2] - limb.ankle[2]
      + pivot[2] * (1 - Math.cos(pitch)) - pivot[1] * Math.sin(pitch);
    pose.feet![side] = [across, lift, forward, 0, pitch];
    pose.toes![side] = -Math.max(0, pitch);
    pose.knees![side] = [sign * .14 + x * .18, 0, 1];
    // Keep both support targets within leg reach even at maximum width.
    const dx = limb.ankle[0] + sign * width * ((pose.stance ?? 1) - 1) / 2 + across - limb.hip[0] - sway;
    const dz = limb.ankle[2] + forward - limb.hip[2];
    const reach = Math.sqrt(Math.max(.01, (.984 * limb.length) ** 2 - dx * dx - dz * dz));
    rise = Math.min(rise, limb.ankle[1] + lift + reach - limb.hip[1]);
  }
  const twist = Math.cos(angle) * z * .045;
  const roll = Math.sin(angle) * .025;
  const lean = running ? .09 : .04;
  const arm = (side: number): NonNullable<typeof pose.left> => {
    const drive = -side * Math.cos(angle) * z * (running ? .44 : .23);
    const elbow = drive + (running ? 1 : .4);
    return [[side * (.3 + lateral * .08), -Math.cos(drive), Math.sin(drive)],
      [side * (.36 + (rig.skirtRoom ?? 0) * 4), -Math.cos(elbow), Math.sin(elbow)]];
  };
  return {...pose, rise, sway, left: arm(1), right: arm(-1),
    pelvis: [0, -twist, roll], torso: [z * lean, twist, -x * lean - roll * .8],
    head: [-z * lean * .7, -twist * .25, x * lean * .55]} satisfies typeof pose;
}

export function garageWalkingCycle(root: Object3D, running = false, direction = 0) {
  let cache = cycles.get(root);
  if (!cache) {
    cache = {rig: measureHubGait(root), clips: []};
    cycles.set(root, cache);
  }
  const index = direction + (running ? 8 : 0);
  const cached = cache.clips[index];
  if (cached) return cached;
  const {rig} = cache;
  const x = -Math.sin(direction * octant), z = Math.cos(direction * octant);
  // Shorten sideways shuffles more than diagonals to stay inside hip reach.
  const side = Math.abs(x) ** 3;
  const stride = direction === 0 ? gaitCycleDistance(running ? "run" : "walk", rig)
    : rig.scale * (running ? 1.6 - .48 * side : .98 - .28 * side);
  const keys = (direction === 0 && !running ? rig.walk?.keys : undefined) ?? Array.from({ length: 49 }, (_, i) => {
    const phase = i / 48;
    const pose = direction !== 0 ? directionalStep(phase, rig, running, x, z, stride)
      : running ? fitRunning(phase, "run", rig) : sampleHubGait(phase, "walk", rig);
    return [phase, pose] as const;
  });
  const cycle = { stride, emote: {...requests[index], keys} };
  cache.clips[index] = cycle;
  return cycle;
}

export function resolveGarageMotion(root: Object3D, request: Emote) {
  const index = requests.indexOf(request);
  return index < 0 ? request : garageWalkingCycle(root, index >= 8, index % 8).emote;
}

type Motion = { distance: number; running: boolean; forward: number; right: number };
export class GarageStride {
  private phase = 0;
  private distance = 0;
  private direction = 0;

  sample(root: Object3D, roster: RosterEmotePlayback, walker: Motion, step: number) {
    const angle = Math.atan2(walker.right, walker.forward);
    // Hysteresis prevents a grazing wall or a thumbstick near a boundary
    // from alternating between two expensive actions every frame.
    if (Math.cos(angle - this.direction * octant) < Math.cos(octant * .56))
      this.direction = (Math.round(angle / octant) + 8) % 8;
    roster.select(requests[this.direction + (walker.running ? 8 : 0)]);
    const {stride} = garageWalkingCycle(root, walker.running, this.direction);
    // Integrate actual floor travel. Re-dividing the odometer by a new
    // stride on Shift or a direction change would switch supporting feet.
    this.phase = gaitPhase(this.phase + Math.max(0, walker.distance - this.distance) / stride);
    this.distance = walker.distance;
    roster.update(Math.min(.08, step), this.phase);
  }
}
