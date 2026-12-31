import type { LayoutObject, V3 } from "../worldBuilder/document/layoutDocument.ts";

export type PracticePhase = "departure" | "airborne" | "arrived";
export type PracticeReading = { phase:PracticePhase; settlingSince:number|null };
type AircraftPose = { position:V3; speed:number; rotation:readonly number[]; bellyOffset:number };

/** Compare against the actual oriented runway slab, including relocated editor runways. */
function runwayRelative(runway:LayoutObject, p:V3) {
  const a=runway.yaw*Math.PI/180, dx=p[0]-runway.position[0], dz=p[2]-runway.position[2];
  return {
    cross:dx*Math.cos(a)-dz*Math.sin(a), along:dx*Math.sin(a)+dz*Math.cos(a),
    height:p[1]-runway.position[1]-runway.size[1],
  };
}

export function advanceFlightPractice(previous:PracticeReading, from:LayoutObject, to:LayoutObject,
    aircraft:AircraftPose, tick:number):PracticeReading {
  if(previous.phase==="arrived") return previous;
  if(previous.phase==="departure") {
    const p=runwayRelative(from,aircraft.position);
    if(Math.abs(p.cross)<=from.size[0]/2+30 && Math.abs(p.along)<=from.size[2]/2+180 &&
        p.height-aircraft.bellyOffset>4 && aircraft.speed>3)
      return {phase:"airborne",settlingSince:null};
    return previous;
  }
  const p=runwayRelative(to,aircraft.position);
  const upright=1-2*(aircraft.rotation[0]**2+aircraft.rotation[2]**2);
  const settled=Math.abs(p.cross)<to.size[0]/2-1 && Math.abs(p.along)<to.size[2]/2-1 &&
    Math.abs(p.height-aircraft.bellyOffset)<.37 && upright>.975 && Math.abs(aircraft.speed)<2;
  if(!settled) return previous.settlingSince===null?previous:{phase:"airborne",settlingSince:null};
  if(previous.settlingSince===null || tick<previous.settlingSince) return {phase:"airborne",settlingSince:tick};
  return tick-previous.settlingSince>=60?{phase:"arrived",settlingSince:null}:previous;
}

export function runwayDirection(target:LayoutObject, p:V3) {
  const dx=target.position[0]-p[0], dz=target.position[2]-p[2];
  const bearing=(Math.atan2(dx,-dz)*180/Math.PI+360)%360;
  const compass=["N","NE","E","SE","S","SW","W","NW"][Math.round(bearing/45)%8];
  return compass+" · "+(Math.round(Math.hypot(dx,dz)/50)*.05).toFixed(2)+" game km";
}
