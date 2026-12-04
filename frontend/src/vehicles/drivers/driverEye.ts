import type { Mesh } from "three";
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
/** The current seated rig owns both its mirror mask and its selected head
 * surfaces. Registration identity changes when that rig is replaced. */
export type DriverHeadView = {
  readonly withHeadVisible: RestoreHead;
  readonly meshes: () => readonly Mesh[];
};
const headViews = new Map<string, DriverHeadView>();

export function registerDriverHeadView(actorId: string, render: RestoreHead,
  meshes: DriverHeadView["meshes"] = () => []) {
  const view: DriverHeadView = { withHeadVisible: render, meshes };
  headViews.set(actorId, view);
  return () => { if (headViews.get(actorId) === view) headViews.delete(actorId); };
}

export function readDriverHeadView(actorId: string) {
  return headViews.get(actorId);
}

/** A mirror render sees authored head/hair visibility. Always restore the
 * first-person mask, including when the secondary render throws. */
export function withDriverHeadVisible<T>(actorId: string, render: () => T): T {
  const view = headViews.get(actorId);
  return view ? view.withHeadVisible(render) : render();
}
