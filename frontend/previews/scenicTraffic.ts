import type { StreetControl } from "../src/worldBuilder/roads/streetControls.ts";
import { controlledApproach } from "../src/worldBuilder/roads/streetControls.ts";
import type { V3 } from "../src/worldBuilder/document/layoutDocument.ts";

type CruiseState = { speed:number; dwell:number; stopped?:StreetControl };
export function startCruise():CruiseState {return {speed:0,dwell:0};}

/** Meters advanced from the driver's eye this frame. Leave room for the front bumper. */
export function advanceCruise(state:CruiseState,controls:StreetControl[],eye:V3,target:V3,seconds:number,dt:number) {
  const dx=target[0]-eye[0],dz=target[2]-eye[2],length=Math.hypot(dx,dz)||1;
  const approach=controlledApproach(controls,eye,[dx/length,dz/length],seconds);
  const wait=approach && (approach.indication==="red" || approach.indication==="amber" ||
    approach.indication==="stop" && state.stopped!==approach.control);
  const remaining=wait ? Math.max(0,approach.distance-2) : Infinity;
  const goal=Math.min(7,Math.sqrt(2*2.8*remaining));
  state.speed=Math.max(0,Math.min(state.speed+2*dt,goal));
  const held=!!(wait && remaining<.04);
  if(held && approach.indication==="stop") {
    state.dwell+=dt;
    if(state.dwell>=1.1)state.stopped=approach.control;
  } else {state.dwell=0;if(!approach)state.stopped=undefined;}
  return {step:Math.min(remaining,state.speed*dt),held:held?approach?.indication:undefined};
}
