// Opposing heads share an approach. Each 28 s turn ends with amber and
// a two-second all-red clearance before the perpendicular approach opens.
export function signalApproach(yawDegrees: number): 0 | 1 {
  return Math.abs(Math.floor(yawDegrees / 90 + .5) % 2) as 0 | 1;
}
export function signalIndication(approach: 0 | 1, seconds: number): "red" | "amber" | "green" {
  const turn = 28;
  const cycle = turn * 2;
  const elapsed = ((seconds + approach * turn) % cycle + cycle) % cycle;
  if (elapsed < 22) return "green";
  if (elapsed < turn - 2) return "amber";
  return "red";
}

// Centers measured on the normalized Downtown_SignalHead. Its lanterns
// open towards local −X, below the original visors and clear of the reflectors.
export const signalLenses = [
  { indication: "red", y: .775, color: "#ff3025" },
  { indication: "amber", y: .514, color: "#ffb52b" },
  { indication: "green", y: .253, color: "#39ed89" },
] as const;

export type Movement="left"|"through"|"right";
// Mast heads are numbered from the curb towards the centre divider.
export function dedicatedMovement(index:number,heads:number):Movement {
  return index===0?"right":index===heads-1?"left":"through";
}
export type WalkState="wait"|"walk"|number;
export type StreetProgram={dedicated:boolean; clearance:number};

// One walk interval for every marked crossing, with a steady hand before
// the first vehicle release. A numeric indication is a flashing hand.
export function crossingState(elapsed:number,clearance:number):WalkState {
  if(elapsed<0 || elapsed>=7+clearance)return "wait";
  return elapsed<7?"walk":Math.ceil(7+clearance-elapsed);
}
function phase(program:StreetProgram,seconds:number){
  const vehicles=program.dedicated?80:56;
  const cycle=vehicles+7+program.clearance+2;
  const time=((seconds%cycle)+cycle)%cycle;
  return {time,vehicles};
}
export function profileWalk(program:StreetProgram,seconds:number){
  const {time,vehicles}=phase(program,seconds);
  return crossingState(time-vehicles,program.clearance);
}
export function movementIndication(group:0|1,seconds:number,program?:StreetProgram,movement?:Movement){
  if(!program)return signalIndication(group,seconds);
  const {time}=phase(program,seconds);
  if(program.dedicated && movement==="left"){
    const turn=time-56-12*group;
    return turn<0 || turn>=10?"red":turn<7?"green":"amber";
  }
  return time<56?signalIndication(group,time):"red";
}
