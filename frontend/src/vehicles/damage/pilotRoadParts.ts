import { closeBrzInspection } from "./brzInspection.ts";
import type { Object3D } from "three";
import { fitRoadParts, type RoadPilot } from "./roadPartFits.ts";
import { createRoadParts } from "./roadParts.ts";

function attach(root: Object3D, model: RoadPilot, scene: Object3D) {
  const fit = fitRoadParts(root, model);
  const rig = createRoadParts(root, fit.bindings, scene);
  return {
    root,
    update(value: number, dt: number) {
      fit.sync();
      rig.update(value, dt);
    },
    dispose() {
      rig.dispose();
      fit.dispose();
    },
  };
}

/** No mesh searches or index copies on intact vehicles. A first snapshot
 * with an existing loss hides the part without replaying its impact. */
export function pilotRoadParts(model: RoadPilot) {
  let active: ReturnType<typeof attach> | undefined;
  let previous: number | undefined;
  function reset() {
    if (active && model === "brz") closeBrzInspection(active.root);
    active?.dispose();
    active = undefined;
    previous = undefined;
  }
  return {
    reset,
    update(root: Object3D | null, scene: Object3D, value: number | undefined, dt: number) {
      if (value === undefined || !root?.children.length) return reset();
      if (active && active.root !== root) reset();
      if (!value) {
        if (active) reset();
      } else {
        if (model === "brz" && value !== previous) closeBrzInspection(root);
        if (!active) {
          active = attach(root, model, scene);
          if (previous === 0) active.update(0, 0);
        }
        active.update(value, dt);
      }
      previous = value;
    },
  };
}
