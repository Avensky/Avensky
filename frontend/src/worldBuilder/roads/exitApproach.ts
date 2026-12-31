// Metres upstream of the stop bar. Arrow groups give the counts and
// movements. The widening lengths still need a field check.
export const coronadoExit={
  entryLanes:1,laneWidth:3.6,stopSetback:14.115,solid:32,
  turns:["left","through","right"],
  destinations:["Coronado Ave east","Hollister St","Coronado Ave west"],
  widen:[{start:170,end:132},{start:78,end:43}],
  arrows:[180,130,80,36,8],
};
export function ease(a:number,b:number,s:number) {
  const u=Math.min(1,Math.max(0,(s-a)/(b-a)));
  return u*u*(3-2*u);
}
export function exitApproach(spec:typeof coronadoExit) {
  const {entryLanes,turns,widen,laneWidth}=spec;
  if(!Number.isInteger(entryLanes)||entryLanes<1||widen.length+entryLanes!==turns.length||
    !(laneWidth>=3 && laneWidth<=4.5)||spec.destinations.length!==turns.length||
    widen.some(({start,end},i)=>!(start>end && end>=spec.solid && (i===0||start<=widen[i-1].end))))
    throw Error("Check exit lane widths, destinations and widening distances.");
  return (remaining:number)=>{
    const count=entryLanes+widen.filter(w=>remaining<=w.end).length;
    const width=laneWidth*widen.reduce((sum,w)=>sum+ease(w.start,w.end,remaining),entryLanes);
    return {count,width};
  };
}

// The terminal has two separate turns. The single-lane upstream section,
// taper and storage lengths are working estimates for the northbound exit.
export const coronadoNorthExit={
  entryLanes:1,laneWidth:3.65,stopSetback:19,solid:32,
  turns:["left","right"],destinations:["Coronado Ave west","Coronado Ave east"],
  widen:[{start:154,end:105}],arrows:[64,8],
};
