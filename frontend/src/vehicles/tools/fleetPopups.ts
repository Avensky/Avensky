import type { Object3D, Vector2 } from "three";
import { VehicleFlags } from "../../store/input/protocol/inputMasks.ts";
import { fitMiataPopups } from "./miataPopups.ts";
import { fitTruenoPopups } from "./truenoPopups.ts";
import { bindGarageWink, bindPopupBeams, createPopupWink, hasFleetPopups } from "./popupWink.ts";

const ease = (t: number) => t * t * (3 - 2 * t);
const clearance = (t: number) => ease(Math.max(0, (t - .85) / .15));

export function fitFleetPopups(model: string, root: Object3D, owner: string | (() => void)) {
  if (!hasFleetPopups(model)) return;
  const rig = model.startsWith("review-miata-") ? fitMiataPopups(root) : fitTruenoPopups(model, root);
  if (!rig) return;
  const motion = createPopupWink();
  const beam = { model, left: 0, right: 0 };
  const release = typeof owner === "string" ? bindPopupBeams(owner, beam)
    : bindGarageWink(model, side => { motion.wink(side); owner(); });
  let travel: number | undefined;
  return {
    step(dt: number, mask: number, cluster: number, playerMask: number, faces?: Vector2) {
      const power = cluster & 8 ? 2 : mask & VehicleFlags.HEADLIGHTS ? 1 : 0;
      const target = power ? 1 : 0;
      travel ??= target;
      const speed = Math.max(0, Math.min(.08, dt)) / (power === 2 ? .18 : .36);
      travel = target ? Math.min(1, travel + speed) : Math.max(0, travel - speed);
      const active = motion.step(dt, ease(travel), playerMask);
      rig.set(motion.left, motion.right, power);
      beam.left = clearance(motion.left);
      beam.right = clearance(motion.right);
      faces?.set(Number(motion.left >= .9999), Number(motion.right >= .9999));
      return active || travel !== target;
    },
    dispose() { release(); rig.dispose(); },
  };
}
