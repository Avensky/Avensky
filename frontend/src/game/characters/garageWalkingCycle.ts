import type { Object3D } from "three";
import { measureHubGait } from "../hub/measureHubGait";
import { gaitCycleDistance, sampleHubGait } from "../hub/hubGait";
import type { Emote } from "./garageEmotes";

// Compile one fitted walking loop on first use, in the same rest pose as
// the idle mixer. The room moves the root and supplies actual floor travel.
const cycles = new WeakMap<Object3D, { stride: number; emote: Emote }>();
export const walkRequest: Emote = { id: "garage-free-walk", name: "Walk", duration: 1, keys: [] };
export function garageWalkingCycle(root: Object3D) {
  const cached = cycles.get(root);
  if (cached) return cached;
  const rig = measureHubGait(root);
  const keys = rig.walk?.keys ?? Array.from({ length: 49 }, (_, i) =>
    [i / 48, sampleHubGait(i / 48, "walk", rig)] as const);
  const cycle = { stride: gaitCycleDistance("walk", rig), emote: { ...walkRequest, keys } };
  cycles.set(root, cycle);
  return cycle;
}
