import type { CameraPoint } from "../../utils/starterDriverCamera";
import { canonicalVehicleId } from "../vehicleIdentity.ts";

/** A measured, settled eye in the complete vehicle's source-model frame.
 * Steering never moves this anchor; saved editor cameras bypass it entirely. */
export type DriverEye = { vehicle: string; position: CameraPoint };
const eyes = new Map<string, DriverEye>();

export function publishDriverEye(actorId: string, vehicle: string, position: CameraPoint) {
  const eye = { vehicle: canonicalVehicleId(vehicle), position };
  eyes.set(actorId, eye);
  return () => { if (eyes.get(actorId) === eye) eyes.delete(actorId); };
}

export function readDriverEye(actorId: string, vehicle: string | null | undefined) {
  const eye = eyes.get(actorId);
  return eye?.vehicle === canonicalVehicleId(vehicle) ? eye.position : undefined;
}

type RestoreHead = <T>(render: () => T) => T;
const headViews = new Map<string, RestoreHead>();

export function registerDriverHeadView(actorId: string, render: RestoreHead) {
  headViews.set(actorId, render);
  return () => { if (headViews.get(actorId) === render) headViews.delete(actorId); };
}

/** A mirror render sees authored head/hair visibility. Always restore the
 * first-person mask, including when the secondary render throws. */
export function withDriverHeadVisible<T>(actorId: string, render: () => T): T {
  const view = headViews.get(actorId);
  return view ? view(render) : render();
}
