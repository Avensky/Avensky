import type { Object3D } from "three";

type Source = { model: Object3D; release?: () => void };
const sources = new Map<string, Source>();

// Only the occupied car lends its plates to the actor. Return them before
// the model's material and static-batch owners are torn down or replaced.
export function bindBrzPedalSource(player: string, model: Object3D) {
  sources.get(player)?.release?.();
  const source: Source = { model };
  sources.set(player, source);
  return () => {
    if (sources.get(player) !== source) return;
    source.release?.();
    sources.delete(player);
  };
}

export function readBrzPedalSource(player: string) { return sources.get(player); }
