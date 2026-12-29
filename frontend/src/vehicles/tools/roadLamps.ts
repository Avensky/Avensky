import type { Object3D, Vector3 } from 'three';
import { VehicleFlags } from '../../store/input/protocol/inputMasks';
import { useVisualAlignmentStore } from '../../store/presentation/visualAlignmentStore';
import type { RosterEntity } from '../rosterSelector';
import { lensProfiles } from "./roadLensData.ts";
export { AE_HINGE, bytes, lensGeometry, lensProfiles, SERVICE_BRAKE_LAMP, type RoadLensProfile } from "./roadLensData.ts";
import outlets from './exhaustOutlets.json';
import { starterDriverModel } from '../../utils/starterDriverCamera';

export const exhaustOutlets:Record<string,number[][]> = outlets;
export function popupAngle(angle:number, on:boolean, high:boolean, dt:number) {
  return angle+((on ? -Math.PI/3 : 0)-angle)*(1-Math.exp(-(high ? 22 : 5)*Math.max(0,dt)));
}
type Tone='head'|'tail'|'stop'|'plate'|'fog'|'amber';
export function lampSignal(kind: Tone|'left'|'right', night:boolean, brake:boolean, mask=0, blink=false, high=false): Tone|null {
  if (kind==='left'||kind==='right') {
    const flag=kind==='left' ? VehicleFlags.BLINKER_LEFT : VehicleFlags.BLINKER_RIGHT;
    return blink && (mask & (flag|VehicleFlags.HAZARDS)) ? 'amber' : null;
  }
  if (kind==='stop') return brake ? 'stop' : null;
  if (kind==='tail' && brake) return 'stop';
  if (kind==='fog' && high) return null;
  return night ? kind : null;
}

// Full rigs draw in their imported frame. Batched LODs start at the tire floor.
// The same offset positions lens faces, projected beams and exhaust effects.
export function modelOffset(car:RosterEntity, out:Vector3) {
  const id=car.vehicle_id??'';
  const report=useVisualAlignmentStore.getState().reports[car.id];
  if (report?.model===id) return out.fromArray(report.offset);
  // Camera, hero and vehicle effects share this fallback. Starter aliases use
  // the canonical source floor, while an exact full-rig report always wins.
  const floor=(car.collider?.nominal_wheel_center_y??0)-(car.collider?.wheel_radius??.33);
  const source=lensProfiles[id]??lensProfiles[starterDriverModel(id)??''];
  return out.set(0,floor-(source?.floor??0),0);
}
export function placeModel(body:Object3D,car:RosterEntity,offset:Vector3) {
  modelOffset(car,offset);
  body.position.add(offset.applyQuaternion(body.quaternion));
  body.updateMatrix();
}
