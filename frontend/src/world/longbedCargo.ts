import { Euler, Quaternion, Vector3 } from "three";
import type { LongbedTrip } from "../game/hub/longbed";
import type { InterpolatedPhysicsSnapshot } from "../hooks/usePhysicsInterpolator";
import { carrierFit, type LongbedFrame } from "./longbedMotion.ts";

type Load = { actor:string; trip:LongbedTrip; frame:LongbedFrame };
let aboard: Load | undefined;

// Only the local, solo delivery presenter can override geometry. Input,
// collision and admission always read the original world transforms.
export function showCargo(actor:string,trip:LongbedTrip,frame:LongbedFrame) {
  aboard = {actor,trip,frame};
}

export function clearCargo(actor:string) {
  if (aboard?.actor===actor) aboard=undefined;
}

// Rigidly relocate the existing exterior and all its simulated wheel hubs.
// Preserve suspension, steering and damage while the server holds the car at
// its origin. Never write into a shared network or interpolation sample.
export function cargoView(source:InterpolatedPhysicsSnapshot|null):InterpolatedPhysicsSnapshot|null {
  if (!aboard || !source || source.id!==aboard.actor || source.vehicle_id!==aboard.trip.vehicle) return source;
  const {trip,frame} = aboard;
  const road = new Quaternion().setFromEuler(new Euler(-Math.atan(trip.grade??0),trip.yaw,0,"YXZ"));
  const rotation = road.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),-frame.carPitch));
  const position = new Vector3(0,frame.carY,frame.carZ).applyQuaternion(road).add(new Vector3().fromArray(trip.drop));
  const inverse = new Quaternion().fromArray(source.rotation).invert();
  const origin = new Vector3().fromArray(source.position);
  const axles = (source.wheels??[]).map(w=>new Vector3().fromArray(w.position).sub(origin).applyQuaternion(inverse));
  const radius = source.collider?.wheel_radius ?? carrierFit(trip.vehicle).radius;
  const clearance = axles.length
    ? axles.reduce((sum,hub,i)=>sum+(source.wheels![i].radius??radius)-hub.y,0)/axles.length
    : radius-(source.collider?.nominal_wheel_center_y??0);
  position.add(new Vector3(0,clearance,0).applyQuaternion(rotation));
  const delta = rotation.clone().multiply(inverse);
  const wheels = source.wheels?.map((wheel,i)=>({
    ...wheel, position:axles[i].applyQuaternion(rotation).add(position).toArray(),
    rotation:new Quaternion().fromArray(wheel.rotation).premultiply(delta).toArray(),
    wheel_speed:frame.wheelSpeed,
  }));
  return {...source,position:position.toArray(),rotation:rotation.toArray(),wheels};
}
