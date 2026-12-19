import type { Object3D } from "three";
import type { suspensionRig } from "./suspensionRig.ts";
import { suspensionView, observeSuspension } from "./suspensionPreview.ts";
import { currentTune, observeTune, pulseFor } from "../../vehicles/tuning/store.ts";
import { evaluate, type Tune } from "../../vehicles/tuning/geometry.ts";
import { surfaceController } from "../../vehicles/tuning/surfaces.ts";
import { getVehicleStockPerformance } from "../heroes/vehiclePerformance.ts";
import { garageSpec, subscribeGarageSpecs } from "../../net/garageSpecs.ts";

export function readings(model: string, tune = currentTune(model)) {
  const { road } = suspensionView(model);
  const stock = getVehicleStockPerformance(model);
  return evaluate(model, tune, {
    ...stock,
    roadMM: road.height * 10,
    spring: road.spring,
    front: garageSpec(model)?.front,
  });
}

// Both the admin inspector and the offline turntable use this adapter. No render loop when settled.
export function connectWorkshop(
  root: Object3D,
  model: string,
  pose: NonNullable<ReturnType<typeof suspensionRig>>,
  invalidate: () => void,
  shared?: (v: Tune) => void,
) {
  const paint = surfaceController(root, model);
  let lastPulse = pulseFor(model),
    sequence = 0;
  const refresh = () => {
    const { stance, hop } = suspensionView(model);
    const t = currentTune(model);
    const freq = 1.55 * Math.sqrt((t.spring / 100) * (1 + suspensionView(model).road.spring / 10));
    const pulse = pulseFor(model);
    if (pulse !== lastPulse && pulse) sequence++;
    lastPulse = pulse;
    pose.fit(model, t, sequence, freq);
    shared?.(t);
    pose.set({ ...stance, front: stance.front + t.front.height, rear: stance.rear + t.rear.height }, hop);
    paint.set(t.surface);
    invalidate();
  };
  const stop = [observeSuspension(refresh), observeTune(refresh), subscribeGarageSpecs(refresh)];
  refresh();
  return {
    paint,
    refresh,
    dispose() {
      stop.forEach((fn) => fn());
      pose.reset();
      paint.clear();
      invalidate();
    },
  };
}
