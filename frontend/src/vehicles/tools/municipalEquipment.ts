import type { Object3D } from "three";
import { municipalPreview } from "../municipalPreview.ts";
import { fireLadder } from "./fireLadder.ts";
import { fireSignals } from "./fireSignals.ts";
import { sweeperEquipment } from "./sweeperEquipment.ts";

export type AerialRoadTest = {
  lights: "off" | "low" | "high";
  signal: "off" | "left" | "right" | "hazards";
  brake: boolean;
  reverse: boolean;
  work: boolean;
};

// Reference-only rigs share the garage position control. Neither the server
// work snapshot list nor any player or world state is involved.
export function municipalEquipment(id: string, root: Object3D) {
  const preview = municipalPreview(id);
  if (!preview) return;
  const engine = id === "review-fire-engine";
  const ladder = engine ? fireLadder(root) : undefined;
  if (engine && !ladder) return;
  const hardware = engine ? fireSignals(root) : sweeperEquipment(root);
  if (!hardware) return;
  const signals = {
    sweeping: false, warning: false, headlights: false, braking: false, reducedMotion: false,
    highBeam: false, left: false, right: false, hazards: false, reverse: false, work: false,
  };
  let active = false, disposed = false, clean = true;
  function update(dt: number) {
    if (disposed || (clean && !active)) return false;
    clean = true;
    active = hardware!.update(dt, signals);
    return active;
  }
  return {
    label: preview.tool, seconds: ladder?.seconds ?? 0,
    stops: ladder?.stops ?? [{name:"Stopped",at:0}, {name:"Sweep",at:1}],
    set(at: number) {
      if (disposed || !Number.isFinite(at)) return;
      if (ladder) ladder.set(at);
      else {
        if (at === 1 && signals.reducedMotion) {
          // One discrete brush step per press, with no frame loop.
          signals.sweeping = true;
          hardware.update(.1,signals);
        }
        signals.sweeping = at === 1 && !signals.reducedMotion;
        clean = false;
      }
    },
    reduce(reduced: boolean) {
      signals.reducedMotion = reduced;
      if (reduced) signals.sweeping = false;
      clean = false;
    },
    lights(enabled: boolean, reduced: boolean) {
      signals.warning = enabled;
      if (!engine) signals.headlights = signals.work = enabled;
      signals.reducedMotion = reduced;
      clean = false;
    },
    road: engine ? (test: AerialRoadTest, reduced: boolean) => {
      if (disposed) return;
      signals.headlights = test.lights !== "off";
      signals.highBeam = test.lights === "high";
      signals.left = test.signal === "left";
      signals.right = test.signal === "right";
      signals.hazards = test.signal === "hazards";
      signals.reverse = test.reverse;
      signals.braking = test.brake;
      signals.work = test.work;
      signals.reducedMotion = reduced;
      clean = false;
    } : undefined,
    tick: update,
    reset() {
      if (disposed) return;
      disposed = true;
      ladder?.reset();
      hardware.dispose();
    },
  };
}
