import type { Object3D } from "three";
import { measureHubGait } from "../hub/measureHubGait";
import { gaitCycleDistance, sampleHubGait } from "../hub/hubGait";
import type { Emote } from "./garageEmotes";

// Compile one fitted walking loop on first use, in the same rest pose as
// the idle mixer. The room moves the root and supplies actual floor travel.
type Cycle = { stride: number; emote: Emote };
const cycles = new WeakMap<Object3D, Cycle>();
const runs = new WeakMap<Object3D, Cycle>();
export const runRequest: Emote = { id: "garage-free-run", name: "Run", duration: 1, keys: [] };
export const walkRequest: Emote = { id: "garage-free-walk", name: "Walk", duration: 1, keys: [] };
export function garageWalkingCycle(root: Object3D, running = false) {
  const cache = running ? runs : cycles;
  const kind = running ? "run" : "walk";
  const cached = cache.get(root);
  if (cached) return cached;
  const rig = measureHubGait(root);
  const keys = (running ? undefined : rig.walk?.keys) ?? Array.from({ length: 49 }, (_, i) =>
    [i / 48, sampleHubGait(i / 48, kind, rig)] as const);
  const cycle = { stride: gaitCycleDistance(kind, rig), emote: { ...(running ? runRequest : walkRequest), keys } };
  cache.set(root, cycle);
  return cycle;
}
