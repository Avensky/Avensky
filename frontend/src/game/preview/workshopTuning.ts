import type { Object3D } from "three";
import type { suspensionRig } from "./suspensionRig.ts";
import { suspensionView, observeSuspension, previewSetting } from "./suspensionPreview.ts";
import { hydraulicPresetFor } from "../../net/suspensionKits.ts";
import { currentTune, observeTune, pulseFor } from "../../vehicles/tuning/store.ts";
import { evaluate, type Tune } from "../../vehicles/tuning/geometry.ts";
import { surfaceController } from "../../vehicles/tuning/surfaces.ts";
import { getVehicleStockPerformance } from "../heroes/vehiclePerformance.ts";
import { garageSpec, subscribeGarageSpecs } from "../../net/garageSpecs.ts";

// The model already has the measured axle Z positions. Match the hydraulic
// mounts in vehicle_tuning.rs without changing the driver's stored offsets.
function mountedTune(model: string, tune: Tune): Tune {
  if (model !== "brz" || !hydraulicPresetFor(model, previewSetting(model))) return tune;
  return {
    ...tune,
    front: { ...tune.front, offset: tune.front.offset - 18 },
    rear: { ...tune.rear, offset: tune.rear.offset - 42 },
  };
}

export function readings(model: string, tune = currentTune(model)) {
  const { road, roadMM } = suspensionView(model);
  const stock = getVehicleStockPerformance(model);
  return evaluate(model, mountedTune(model, tune), {
    ...stock,
    roadMM,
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
    const { stance, hop, road } = suspensionView(model);
    const t = mountedTune(model, currentTune(model));
    const freq = 1.55 * Math.sqrt((t.spring / 100) * (1 + road.spring / 10));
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
