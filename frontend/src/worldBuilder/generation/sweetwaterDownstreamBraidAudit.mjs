// Feasibility screen for the outstanding E Street braid, not another
// road generator. Keep both native branch directions and their actual
// shared signal port in view; a centerline that passes grade/radius
// constraints is not acceptable without full paved-envelope clearance.
import {projectSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {ribbonPort,fitSweetwaterPort,portRibbonOverlap} from './sweetwaterRegionalPorts.mjs';

const w=3.65;
function outsidePort(p,offset,lanes,left,right){
 const f=1-p.curvature*offset,n=[-p.tangent[1],p.tangent[0]];
 if(f<=0)throw Error('Braid trial offset folds');
 return {...p,point:[p.point[0]+n[0]*offset,p.point[1],p.point[2]+n[1]*offset],
   curvature:p.curvature/f,grade:p.grade/f,lanes,left,right};
}
const metrics=f=>({accepted:f.accepted,reason:f.reason,length:f.length??null,
 minRadius:f.maxCurvature?1/f.maxCurvature:null,maxGrade:f.maxGrade??null});
export function auditSweetwaterDownstreamBraidSockets(native,plan,sb){
 const projected=projectSweetwaterReferencePlan(plan),high=projected.find(r=>r.id==='ramp-i5-sr54-4'),
   highStart=ribbonPort(high,sb.highBridgeEnd),signal=ribbonPort(native.find(r=>r.id==='ramp-e-street-signal'),1),
   datum={id:'swr-sb-southern-trial-datum',lanes:{forward:4,backward:0},rows:sb.approach.rows};
 // Candidate two-lane high return sockets along the existing four-lane
 // datum before the H fork. These are not emitted lane groups. The high
 // bridge's real terminal grade and elevation are intentionally fixed.
 const highReturn=[80,100,120,140,160,180,sb.fork.station].map(station=>{
   const i=datum.rows.findIndex(r=>r[5]>=station-1e-8),
     target=outsidePort(ribbonPort(datum,i),3*w,2,w,w+3),
     f=fitSweetwaterPort(highStart,target,{minRadius:85,maxGrade:.08});
   return {target,...metrics(f)};
 });
 // The separate I-5 S -> E Street connector has two native lanes.
 // Trial only its real full-width signal port and fixed straight-core
 // offsets, without mutating the core or claiming a widened bridge.
 const retainedCore=sb.core.rows.slice(0,sb.coreCut+1),
   low=projected.find(r=>r.id==='ramp-i5-sr54-2');
 const directExit=[335,355,375,395,415,435].map(index=>{
   const start=outsidePort(ribbonPort(sb.core,index),3*w,2,w,w+3),
     f=fitSweetwaterPort(start,signal,{minRadius:45,maxGrade:.08});
   const conflicts=f.rows?[{road:sb.core.id,...portRibbonOverlap(f.rows,retainedCore)},
     {road:low.id,...portRibbonOverlap(f.rows,low.rows)},
     {road:sb.approach.id,...portRibbonOverlap(f.rows,sb.approach.rows)}].filter(x=>x.area>.001):[];
   return {start,...metrics(f),conflicts};
 });
 return {highStart,signal,highReturn,directExit,activation:false,
   missing:['coordinated high return grade and merge before H fork',
     'E Street separate direct exit and high exit shared two-lane receiving roadway',
     'shared auxiliary/bridge pavement ownership and level-separated crossings']};
}
