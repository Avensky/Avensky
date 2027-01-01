import { PlayerFlags } from "../../store/input/protocol/inputMasks.ts";

type Side = "left" | "right";

// Each car owns one transient gesture. The normal light switch, high beams
// and manual workshop hinge keep moving underneath it, even during a wink.
export function createPopupWink(open = 1) {
  let side: Side | undefined, queued: Side | undefined, next: Side = "left";
  let horn = false, since = Infinity, elapsed = 0, target = 0;
  let left = 0, right = 0;
  return {
    get left() { return left; },
    get right() { return right; },
    wink(which: Side) { queued = which; },
    step(dt: number, base: number, playerMask = 0) {
      // Two distinct taps of the replicated horn, including touch and pad.
      // A held horn or a long pause cannot retrigger the mechanism.
      since += Math.max(0, dt);
      const pressed = !!(playerMask & PlayerFlags.HONK);
      if (pressed && !horn) {
        if (since <= .5) {
          queued = next;
          next = next === "left" ? "right" : "left";
          since = Infinity;
        } else since = 0;
      }
      horn = pressed;
      left = right = base;
      if (!side) {
        if (!queued) return false;
        side = queued;
        queued = undefined;
        elapsed = 0;
        target = base / open >= .5 ? 0 : open;
      }
      // A demand-rendered garage may resume with seconds of idle time.
      elapsed += Math.max(0, Math.min(.08, dt));
      if (elapsed >= .56) {
        side = undefined;
        return !!queued;
      }
      const t = Math.min(1, elapsed / .20, (.56 - elapsed) / .25);
      const value = base + (target - base) * t * t * (3 - 2 * t);
      if (side === "left") left = value;
      else right = value;
      return true;
    },
  };
}

// This is a momentary control, never a saved garage setting. Only offer
// buttons while the current model actually has independently fitted lids.
type Trigger = (side: Side) => void;
const triggers = new Map<string, Trigger>();
const listeners = new Set<() => void>();
export function subscribeWink(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const garageWink = (id: string) => triggers.get(id);
export function bindGarageWink(id: string, trigger: Trigger) {
  triggers.set(id, trigger);
  for (const listener of listeners) listener();
  return () => {
    if (triggers.get(id) !== trigger) return;
    triggers.delete(id);
    for (const listener of listeners) listener();
  };
}

export const hasFleetPopups = (id: string) => id === "review-miata-mx5-base" || id === "review-miata-mx5-mx5" ||
  id === "review-trueno-ae86-1985" || id === "review-trueno-ae86-project-d" || id === "review-trueno-ae86-pandem-v1";

// The driver's spotlights mount separately from the detailed fleet body.
type Beam = { model: string; left: number; right: number };
const beams = new Map<string, Beam>();
export function bindPopupBeams(entity: string, beam: Beam) {
  beams.set(entity, beam);
  return () => { if (beams.get(entity) === beam) beams.delete(entity); };
}
export function popupBeamPower(entity: string, model: string, x: number) {
  const beam = beams.get(entity);
  return beam?.model === model ? x > 0 ? beam.left : beam.right : 1;
}
