import { plateHolders } from "../../vehicles/cosmetics/plateFits.ts";
import {enginePose} from "../../vehicles/engine/enginePose.ts";
import { Vector3, type Box3 } from "three";

export type VehicleDetail = "induction" | "compressor" | "paint" | "finish" | "glass" | "engine" | "wheel" | "backWheel" | "rear" | "nose"
  | "frontBumper" | "rearBumper" | "mirrorCaps" | "spoiler" | "roof"
  | "plate" | "tail" | "leftDoor" | "rightDoor" | "brakes" | "arch" | "side" | "body" | "aero";
export const detailNames: Record<VehicleDetail, string> = {
  induction:"Engine inspection", compressor:"Engine close-up",
  plate: "License plate", tail: "Brake lights", leftDoor: "Left door", rightDoor: "Right door",
  frontBumper: "Front bumper", rearBumper: "Rear bumper", mirrorCaps: "Mirror caps", spoiler: "Spoiler", roof: "Roof",
  paint: "Body paint", finish: "Finish", glass: "Glass", engine: "Hood",
  wheel: "Front wheel", backWheel: "Rear wheel", rear: "Exhaust", nose: "Front grille",
  brakes: "Wheel hub", arch: "Wheel arch", side: "Side profile", body: "Bodywork", aero: "Rear quarter",
};

export function upgradeDetail(id: string): VehicleDetail | null {
  switch (id) {
    case "tires": return "wheel";
    case "brakes": return "brakes";
    case "suspension": return "arch";
    case "gearing": return "side";
    case "weight": return "body";
    case "aero": return "aero";
    case "exhaust": return "rear";
    case "radiator": case "intercooler": return "nose";
    case "turbo": case "intake": case "nitrous": return "engine";
    default: return null;
  }
}

type Shot = { at: Vector3; eye: Vector3; span: number; rise: number };

// Camera guides in the imported car's local space. +Z points toward the grille.
// Keep the eye outside the body. Follow the current pad angle and the model's
// uniform display scale by transforming both points through the same parent.
export function vehicleDetailViews(bounds: Box3, support: Box3, model?:string, hasHood=false): Partial<Record<VehicleDetail, Shot>> {
  if (bounds.isEmpty() || support.isEmpty()) return {};
  const { x: w, y: h, z: l } = bounds.getSize(new Vector3());
  if (!(w > 0 && h > 0 && l > 0 && Number.isFinite(w + h + l))) return {};
  const mid = bounds.getCenter(new Vector3());
  const y = support.min.y;
  const rubber = support.getSize(new Vector3());
  const measured = rubber.y > .19 * h && rubber.y < .72 * h && rubber.z > l * .52;
  const diameter = measured ? rubber.y : Math.max(h * .39, l * .135);
  const hubX = measured ? support.min.x : mid.x - .43*w;
  const hubZ = measured ? support.max.z - diameter / 2 : mid.z + .31*l;
  // The side wall limits the camera pullback. Beyond a 4.4 m coupe, widen
  // the lens for the extra length and the nearer corners of the vehicle.
  const sideLength = Math.min(l, 4.4);
  function shot(x: number, height: number, z: number, dx: number, dy: number, dz: number, span: number, rise: number, distance = w * 1.32) {
    const at = new Vector3(x, height, z);
    return { at, eye: at.clone().add(new Vector3(dx, dy, dz).normalize().multiplyScalar(distance)), span, rise };
  }
  // In the default pad orientation the light rack begins about 4.2 m back.
  // At the garage display scale this leaves 3.1 model meters at rack height
  // and 3.74 below the lamps. Keep the camera outside even larger models.
  const aero = shot(mid.x, y + .57*h, mid.z - .26*l, -.84, .50, -.91, 1.65*w, 1.49*h, .61*l);
  const rear = shot(mid.x, y + .24*h, bounds.min.z + .04*l, -.42, .06, -1, 1.22*w, .72*h, .92*w);
  aero.eye.z = Math.max(aero.eye.z, Math.min(mid.z - 3.1, bounds.min.z - .15));
  rear.eye.z = Math.max(rear.eye.z, Math.min(mid.z - 3.74, bounds.min.z - .42));
  rear.eye.y = Math.min(rear.eye.y, y + .44);
  const holder = model && plateHolders(model)[0]?.faces[0];
  const center = holder && new Vector3(holder.x, holder.y, holder.z).multiplyScalar(.001);
  const at = center && bounds.containsPoint(center) ? center : new Vector3(mid.x, y + .415*h, bounds.min.z + .045*l);
  const plate = shot(at.x, at.y, at.z, 0, .035, -1, .56*w, .44*h, .76*w);
  // Keep both the rear window and low diffuser visible through brake release.
  const tail = shot(mid.x, y + .49*h, bounds.min.z + .05*l, 0, .085, -1, 1.12*w, 1.03*h, 1.03*w);
  tail.eye.z = Math.max(tail.eye.z, Math.min(mid.z - 3.74, bounds.min.z - .42));
  plate.eye.z = Math.max(plate.eye.z, Math.min(mid.z - 3.74, bounds.min.z - .42));
  // The full BRZ, Camaro and A80 shells have the left door at local +X.
  const door = (side: number) => shot(mid.x + side*.39*w, y + .47*h, mid.z, side, .15, .22, .54*l, .97*h, 1.07*w);
  const rearBumper = shot(mid.x, y + .34*h, bounds.min.z + .06*l, -.24, .10, -1, 1.18*w, .76*h, .97*w);
  rearBumper.eye.z = Math.max(rearBumper.eye.z, Math.min(mid.z - 3.74, bounds.min.z - .42));
  const inspection: Partial<Record<VehicleDetail, Shot>> = {};
  if(model){
    const {center,scale,rear}=enginePose(model,bounds,hasHood);
    const frame=(span:number,rise:number)=>shot(center.x,center.y+.18,center.z,-.26,1.24,rear?-1:1,span*scale,rise*scale,2.15);
    inspection.induction=frame(2.35,1.98);
    inspection.compressor=frame(1.39,1.12);
  }
  return {
    ...inspection,
    paint: shot(mid.x - .39*w, y + .46*h, mid.z + .09*l, -1, .23, .83, .68*l, 1.00*h),
    finish: shot(mid.x - .20*w, y + .57*h, mid.z + .30*l, -.78, .72, 1, 1.12*w, .69*h),
    glass: shot(mid.x - .30*w, y + .76*h, mid.z + .04*l, -1, .15, .60, 1.14*w, .77*h),
    engine: shot(mid.x, y + .57*h, mid.z + .31*l, -.32, 1.08, 1, 1.17*w, 1.06*h),
    nose: shot(mid.x, y + .30*h, bounds.max.z - .06*l, -.32, .13, 1, 1.18*w, .79*h),
    wheel: shot(hubX, y + .55*diameter, hubZ, -1, .08, .25, 2.05*diameter, 1.64*diameter),
    backWheel: shot(hubX, y + .73*diameter, measured ? support.min.z + diameter / 2 : mid.z - .31*l, -1, .15, .46, 2.62*diameter, 2.04*diameter),
    brakes: shot(hubX, y + .5*diameter, hubZ, -1, .03, .045, 1.44*diameter, 1.36*diameter),
    arch: shot(hubX, y + .73*diameter, hubZ, -1, .15, -.46, 2.62*diameter, 2.04*diameter),
    // Use the visible silhouette for internal upgrades. The wider views need
    // clearance for the ends of a long car as the camera arcs around it.
    side: shot(mid.x, y + .47*h, mid.z, -1, .075, -.10, 1.41*l + 1.25*(l - sideLength), 1.48*h, 1.24*sideLength),
    body: shot(mid.x, y + .49*h, mid.z, -1, .92, .52, 1.34*l, 1.08*w + .85*h, 1.18*l),
    frontBumper: shot(mid.x, y + .34*h, bounds.max.z - .06*l, .24, .10, 1, 1.18*w, .76*h, .97*w),
    mirrorCaps: shot(mid.x - .44*w, y + .71*h, mid.z + .08*l, -.78, .25, 1, .57*w, .51*h, .83*w),
    roof: shot(mid.x, y + .96*h, mid.z - .08*l, -.32, 1, .46, 1.02*w, .94*w, .98*w),
    spoiler: shot(mid.x, y + .72*h, bounds.min.z + .06*l, -.78, .51, -.78, 1.08*w, .77*h, .9*w),
    aero, rear, rearBumper, plate, tail, leftDoor: door(1), rightDoor: door(-1),
  };
}

// Keep about a quarter of a tire diameter in front of the sidewall. The
// fixed wheel camera looks across the driver on long trucks. Its framed
// height is 1.64 diameters even when the garage scales a truck to fit.
export function rimInspectionNear(near: number, distance: number, framedHeight: number) {
  return Math.max(near, distance - framedHeight * .16);
}

export function detailZoom(shot: Shot, fov: number, canvasHeight: number, width: number, height: number) {
  const projected = 2 * Math.tan(fov * Math.PI / 360) * shot.eye.distanceTo(shot.at);
  return projected / canvasHeight * Math.min(width / shot.span, height / shot.rise);
}
