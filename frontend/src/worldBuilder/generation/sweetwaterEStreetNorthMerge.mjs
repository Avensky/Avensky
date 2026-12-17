// Held E Street -> I-5 north continuation. A single straight NB datum
// retains four travel lanes; the E Street ramp passes above the lower
// flyover and below the high flyover before merging on the north bank.
// This source does not install pavement, signs, fills or colliders.
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {ribbonPort,fitSweetwaterPort,portRibbonOverlap,portRibbonClearance} from './sweetwaterRegionalPorts.mjs';

const w=3.65,h=w/2,half=2*w,mergeIndex=680,dropStart=695,dropEnd=755;
const ease=t=>(t=Math.max(0,Math.min(1,t)),t*t*t*(10+t*(-15+6*t)));
const at=(p,d)=>[p[0]+p[3]*d,p[1],p[2]+p[4]*d];
const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const checked=(a,b)=>{
 const f=fitSweetwaterPort(a,b,{minRadius:45,maxGrade:.08});
 if(!f.accepted)throw Error('Held E Street NB continuation no longer fits: '+f.reason);
 return f;
};
function knot(plan,x,y,z,tx,grade){
 const {origin:[ox,oz],east:[ex,ez],south:[sx,sz]}=plan.localFrame,tz=-Math.sqrt(1-tx*tx);
 return {point:[ox+x*ex+z*sx,y,oz+x*ez+z*sz],tangent:[tx*ex+tz*sx,tx*ez+tz*sz],curvature:0,grade,lanes:1,left:3.2,right:3.2};
}
function targetPort(p){
 const d=2.5*w,f=1-p.curvature*d,n=[-p.tangent[1],p.tangent[0]];
 if(f<=0)throw Error('NB merge offset folds');
 return {...p,point:[p.point[0]+d*n[0],p.point[1],p.point[2]+d*n[1]],grade:p.grade/f,curvature:p.curvature/f,lanes:1,left:h,right:h+3};
}
const receipt=f=>({length:f.length,minRadius:1/f.maxCurvature,maxGrade:f.maxGrade,minForward:f.minForward});

// Direct socket trials are intentionally not reused: the retained legacy
// ramp's descent crosses the new low deck at insufficient clearance.
// The exact native premerge port is the upstream boundary. The two
// intermediate grade/tangent knots preserve the required crossing order.
export function fitSweetwaterEStreetNorthSource(source,plan=buildSweetwaterReferencePlan(),coreCut=380){
 const ref=projectSweetwaterReferencePlan(plan),core=ref.find(r=>r.id==='i5-north-core'),
   merge=ribbonPort(core,mergeIndex),target=targetPort(merge),
   first=knot(plan,30,19.6,75,0,-.015),second=knot(plan,37,12.2,-45,-.04,-.075),
   a=checked(source,first),b=checked(first,second),c=checked(second,target);
 if(source.roadId!=='e-street-to-i5-north'||source.index!==40||coreCut!==380||
    !(coreCut<446&&578<mergeIndex&&mergeIndex<dropStart&&dropStart<dropEnd&&dropEnd<core.rows.length-1))
   throw Error('NB continuation source boundaries changed');
 // Preserve the existing lane and shoulders at the actual upstream cut.
 // Close the inner ramp shoulder before the shared merge edge; the
 // outside shoulder reaches 3 m at the new five-lane carrier.
 const rampRows=[a.rows,b.rows,c.rows.map(r=>[...r.slice(0,6),h+(second.left-h)*(1-ease((r[5]-(c.length-60))/45)),r[7]])];
 rampRows[2].at(-1)[6]=h;
 const before=core.rows.slice(coreCut,mergeIndex+1).map(r=>[
   ...r.slice(0,7),half+(r[7]-half)*(1-ease((r[5]-(merge.station-60))/45))]);
 const after=core.rows.slice(mergeIndex).map(r=>{
   const shoulder=r[7]-half+(3-(r[7]-half))*(1-ease((r[5]-merge.station)/15));
   return [...r.slice(0,7),half+shoulder+w*(1-ease((r[5]-dropStart)/(dropEnd-dropStart)))];
 });
 before.at(-1)[7]=half;after[0][7]=3*w+3;
 const seams={mergeLeft:gap(at(before.at(-1),-before.at(-1)[6]),at(after[0],-after[0][6])),
   mergeInner:gap(at(before.at(-1),half),at(rampRows[2].at(-1),-h)),
   mergeRight:gap(at(rampRows[2].at(-1),h+3),at(after[0],3*w+3)),
   first:gap(a.rows.at(-1).slice(0,3),b.rows[0].slice(0,3)),
   second:gap(b.rows.at(-1).slice(0,3),c.rows[0].slice(0,3))};
 // These are exact raw reference envelopes, not the installed world.
 // Exclude prior deliberately superseded reference east feeder/return
 // tails; an integrated screen must check their actual fitted replacements.
 const other=ref.filter(r=>!['i5-north-core','ramp-i5-sr54-1','e-street-to-sr54-east',
   'ramp-i5-sr54-1-after-e-merge','sr54-east-receiver','sr54-west-approach','ramp-i5-sr54-4'].includes(r.id));
 other.push({...ref.find(r=>r.id==='ramp-i5-sr54-4'),rows:ref.find(r=>r.id==='ramp-i5-sr54-4').rows.slice(0,564)});
 const hits=[];
 for(const [i,rows] of rampRows.entries())for(const q of [...other,{id:'NB-before',rows:before},{id:'NB-after',rows:after}]){
   const r=portRibbonOverlap(rows,q.rows);if(r.area>.00001)hits.push({piece:i,road:q.id,...r});
 }
 // The widened portion must not meet the neighboring inner return.
 for(const q of other){
   const r=portRibbonOverlap(after.slice(0,dropEnd-mergeIndex+1),q.rows);
   if(r.area>.00001)hits.push({piece:'NB-auxiliary',road:q.id,...r});
 }
 const clearance={aOverB:5.95,bOverA:5.95};
 const crossingOrder={overLower:portRibbonClearance(rampRows[1],other.find(r=>r.id==='ramp-i5-sr54-2').rows,clearance),
   underHigh:portRibbonClearance(rampRows[2],other.find(r=>r.id==='ramp-i5-sr54-4').rows,clearance)};
 return {activation:false,source,first,second,target,merge,core,coreCut,mergeIndex,dropStart,dropEnd,
   rampRows,before,after,seams,hits,crossingOrder,fits:[a,b,c].map(receipt),
   // Reserve the whole new elevated feeder as open until its actual
   // dry supports, water/trail clearance and collision ownership pass.
   rampReservations:rampRows.map((rows,i)=>({piece:i,from:rows[0][5],to:rows.at(-1)[5],kind:'bridge-reservation',fillAllowed:false})),
   coreStructure:core.structure,
   rawReferenceClear:hits.every(r=>r.conflictArea===0)&&crossingOrder.overLower.minSigned>=5.95&&crossingOrder.underHigh.maxSigned<=-5.95,
   pending:['Screen packed pavement against all actual held candidate and retained native roads, rail, both trails and river',
     'Compose NB core and western inner return with the actual northern port graph and replay all movements',
     'Physical structures and authoritative collision, regional export/CI and actual runtime comparison']};
}
