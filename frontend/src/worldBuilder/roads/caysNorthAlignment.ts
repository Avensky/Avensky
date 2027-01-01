import survey from "./caysNorthSurvey.json" with {type:"json"};

type Road = {tlid:number;from:number;to:number;points:number[][]};
type Grid = {roads:Road[]};
const incoming = {id:636005456, from:423354202, to:423354204,
  trace:[[2536.48,10765.86],[2465.57,10461.03]]};
const outgoing = {id:195709648, from:5349400, to:5349401,
  trace:[[2414,10302.66],[2424.64,10339.81],[2426.69,10350.12],[2431.91,10376.96],
         [2452.26,10455.69],[2461.78,10493.72],[2473.63,10541.41]]};
const rounded = (n:number) => Math.round(n*1000)/1000;

function ties(road:Road|undefined, registered:typeof incoming) {
  return road && road.from===registered.from && road.to===registered.to &&
    road.points.length===registered.trace.length && road.points.every((p,i)=>
      p.length===2 && Math.hypot(p[0]-registered.trace[i][0],p[1]-registered.trace[i][1])<.021);
}

// Reference stations identify the old digitized road at a photo cross section.
// They never move a lane to the old X. The center of that lane can be metres away.
function referenceAt(road:Road,z:number) {
  let station=0;
  for(let i=1;i<road.points.length;i++) {
    const a=road.points[i-1], b=road.points[i], length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if((z-a[1])*(z-b[1])<=0 && b[1]!==a[1]) {
      const t=(z-a[1])/(b[1]-a[1]);
      return {stationM:station+t*length,point:[a[0]+t*(b[0]-a[0]),z]};
    }
    station+=length;
  }
  throw Error("Photo cross section outside its registered source road");
}

// Source knots store longitudinal-Z eastings and their first derivative on
// both pavement boundaries. Sharing a derivative between consecutive Hermite
// intervals avoids kinks and retains the gentle curve near the Cays.
function sectionAt(z:number) {
  const knots=survey.knots;
  const index=knots.findIndex(k=>k[0]>=z);
  if(index<0 || z<knots[0][0])throw Error("Outside the Cays aerial survey");
  const a=knots[Math.max(0,index-1)],b=knots[Math.max(1,index)],span=b[0]-a[0],t=(z-a[0])/span;
  function boundary(v:number,d:number) {
    return (2*t**3-3*t**2+1)*a[v]+(t**3-2*t*t+t)*span*a[d]
      +(-2*t**3+3*t**2)*b[v]+(t**3-t*t)*span*b[d];
  }
  return [boundary(1,3),boundary(2,4)];
}

export function buildCaysAlignment(grid:Grid) {
  const a=grid.roads.find(r=>r.tlid===incoming.id), b=grid.roads.find(r=>r.tlid===outgoing.id);
  if(!a || !b || !ties(a,incoming) || !ties(b,outgoing))return undefined;
  const points:number[][]=[],innerLane:number[][]=[],outerLane:number[][]=[];
  const crossSections:{z:number;westX:number;eastX:number}[]=[];
  let maxBoundaryResidualM=0;
  for(const [z,westMeasured,eastMeasured] of survey.sourceSections.slice().reverse()) {
    const [west,east]=sectionAt(z), widthX=east-west;
    if(widthX<6.5 || widthX>8.5)return undefined;
    maxBoundaryResidualM=Math.max(maxBoundaryResidualM,Math.abs(westMeasured-west),Math.abs(eastMeasured-east));
    const at=(fraction:number)=>[rounded(west+widthX*fraction),z];
    points.push(at(.5));innerLane.push(at(.25));outerLane.push(at(.75));
    crossSections.push({z,westX:rounded(west),eastX:rounded(east)});
  }
  if(maxBoundaryResidualM>.8)return undefined;
  const start=referenceAt(a,points[0][1]),end=referenceAt(b,points.at(-1)![1]);
  function attachment(ref:typeof start,p:number[]) {
    return {reference:ref.point,survey:p,offsetM:rounded(Math.hypot(p[0]-ref.point[0],p[1]-ref.point[1])),
      status:"adjacent-pavement-unverified" as const};
  }
  return {from:incoming.id,to:-outgoing.id,fromStationM:start.stationM,toStationM:end.stationM,
    points,innerLane,outerLane,crossSections,
    attachments:{from:attachment(start,points[0]),to:attachment(end,points.at(-1)!)},
    source:survey.source,quality:{sections:points.length,maxBoundaryResidualM:rounded(maxBoundaryResidualM),
      nativePixelM:survey.source.nativePixelM,paintPeaks:survey.paintSurvey.peaksZ.length}};
}
