import { MathUtils, type Object3D } from "three";
import { driverFaceTargets } from "./driverFaceRig";

// Seven closures in an 18 s phrase, including one close-spaced pair.
// Individual offsets keep nearby heroes from blinking in unison.
const closures = [1.45, 3.85, 6.90, 7.24, 10.25, 12.65, 16.0];
const period = 18;
export function createAmbientBlink(root: Object3D) {
  const targets = driverFaceTargets(root, "blink");
  const resting = targets.map(() => 0);
  const identity = String(root.userData.hubActorId ?? root.name);
  let seed = 23;
  for (const char of identity) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0;
  const pace = .94 + (seed % 15) / 100;
  const delay = ((seed >>> 4) % 64) / 100;
  let applied = 0;
  function clear() {
    if (applied === 0) return;
    targets.forEach(({ mesh, index }, i) => { mesh.morphTargetInfluences![index] = resting[i]; });
    applied = 0;
  }
  function apply(weight: number) {
    clear();
    if (weight === 0 || !targets.length) return;
    applied = weight;
    targets.forEach(({ mesh, index }, i) => {
      const influences = mesh.morphTargetInfluences!;
      resting[i] = influences[index];
      influences[index] += (1 - influences[index]) * weight;
    });
  }
  return {
    clear, apply, get weight() { return applied; },
    // A demand-rendered view can sleep until the next closure. Zero means
    // the eyelid is moving and needs another draw.
    sample(seconds: number) {
      if (!targets.length) return Infinity;
      const phase = (seconds * pace - delay) % period;
      for (const close of closures) {
        const age = phase - close;
        if (age < 0) {
          clear();
          return -age / pace;
        }
        if (age < .22) {
          apply(MathUtils.smoothstep(age, 0, .072) * (1 - MathUtils.smoothstep(age, .092, .22)));
          return 0;
        }
      }
      clear();
      return (period + closures[0] - phase) / pace;
    },
  };
}
