import { Sphere, Vector3, type Camera } from "three";
import { createVehicleViewFrames, type VehicleViewFrame } from "./drivers/vehicleViewFrames.ts";

/** Projected size follows zoom. Distance keeps cars in a close fight readable
 * on small screens, even when the chase camera sits well behind the driver. */
export type FleetDetail = 'near' | 'medium' | 'far';
export type DetailCandidate = {pixels:number;distance:number;center:number;visible:boolean};
export function fleetDetail(c:DetailCandidate,previous:FleetDetail|undefined,low:boolean,scoped:boolean):FleetDetail|null {
  if(!c.visible)return null;
  const near=previous==='near';
  const distanceLimit=low ? 8 : 14;
  const pixelLimit=low ? 110 : 68;
  if(c.distance <= distanceLimit*(near?1.25:1) || c.pixels >= pixelLimit*(near?.78:1)
      || (scoped && c.center<.22 && c.pixels>=48))return 'near';
  const medium=previous==='medium'||near;
  return c.pixels>=(low?38:25)*(medium?.78:1) ? 'medium' : 'far';
}

/** Choose one shared instance tier for every camera that can see a car. A
 * small mirror has its own pixels; it never inherits the main view's nearby
 * combat/scope promotion or forces an offscreen fleet to full detail. */
export function createFleetViewSelector() {
  const prepare = createVehicleViewFrames(), sphere = new Sphere(), point = new Vector3();
  let views: readonly VehicleViewFrame[] = [];
  return {
    update(camera: Camera, height: number) { views = prepare(camera, height); },
    choose(position: Vector3, size: readonly number[], distance: number, previous: FleetDetail | undefined,
      low: boolean, scoped: boolean): FleetDetail | null {
      // Keep the existing allowance for travel between 10 Hz polls.
      sphere.set(position, Math.hypot(...size) * .5 + 4);
      let chosen: FleetDetail | null = null;
      for (const view of views) {
        if (!view.frustum.intersectsSphere(sphere)) continue;
        point.copy(position).applyMatrix4(view.camera.matrixWorldInverse);
        const depth = -point.z, perspective = view.camera.projectionMatrix.elements[15] === 0;
        if (view.secondary && perspective && depth <= 0) continue;
        const pixels = size[1] * view.height * .5 * view.camera.projectionMatrix.elements[5] /
          (perspective ? Math.max(.01, depth) : 1);
        point.applyMatrix4(view.camera.projectionMatrix);
        const level = fleetDetail({ pixels, distance: view.secondary ? Infinity : distance,
          visible: true, center: Math.hypot(point.x, point.y) }, previous, low, !view.secondary && scoped);
        if (level === "near") return level;
        if (level === "medium" || chosen === null) chosen = level;
      }
      return chosen;
    },
  };
}
