// Held reference plan / production-source reconciliation. All coordinates and
// widths are game metres. No change to the geographic projection or installed
// map; these adapters are candidates for the replacement boundary.
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {sweetwaterChannel,channelFoot} from './sweetwaterGirders.mjs';
import {riverRailReservation} from './southBayRiverCrossings.mjs';

const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const dot=(a,b)=>a.reduce((s,n,i)=>s+n*b[i],0);
const run=(a,b)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
const normal=p=>[p[3],p[4]];
const angle=(a,b)=>Math.atan2(a[0]*b[1]-a[1]*b[0],dot(a,b));
const ease=t=>t*t*t*(10+t*(-15+6*t));
const lerp=(a,b,t)=>a+(b-a)*t;

// Native ribbons carry two cap rows. Only source interior rows (including
// logical start/end at 1/-2) have real directed navigation stations.
export function ribbonPort(road,index){
 const r=road.rows[index],a=road.rows[Math.max(0,index-1)],b=road.rows[Math.min(road.rows.length-1,index+1)];
 if(!r||!a||!b||run(a,b)<1e-8)throw Error('Invalid port '+road.id+':'+index);
 const length=run(a,r)+run(r,b),lanes=road.lanes.forward;
 if(road.lanes.backward||!lanes)throw Error('Port requires a directed lane group: '+road.id);
 if(r[6]<lanes*3.65/2-1e-6||r[7]<lanes*3.65/2-1e-6)throw Error('Port narrower than travel lanes: '+road.id);
 const tangent=[r[4],-r[3]];
 const d=Math.hypot(...tangent);
 if(Math.abs(d-1)>1e-4)throw Error('Invalid port normal: '+road.id);
 return {roadId:road.id,index,point:r.slice(0,3),station:r[5],tangent:tangent.map(v=>v/d),
   curvature:angle(normal(a),normal(b))/length,grade:(b[1]-a[1])/length,lanes,left:r[6],right:r[7]};
}

// Quintic Hermite: match position, heading and signed curvature in plan
// at each end without changing the travel width. Elevation matches both
// grades. The parameter derivatives carry metres; no scale/shear of rows.
function poly(a,b,v,w,m,n){
 const c=[a,v,m/2],p=b-a-v-m/2,q=w-v-m,r=n-m;
 return [...c,10*p-4*q+r/2,-15*p+7*q-r,6*p-3*q+r/2];
}
function evaluate(c,t){return [
 c[0]+t*(c[1]+t*(c[2]+t*(c[3]+t*(c[4]+t*c[5])))),
 c[1]+t*(2*c[2]+t*(3*c[3]+t*(4*c[4]+t*5*c[5]))),
 2*c[2]+t*(6*c[3]+t*(12*c[4]+t*20*c[5]))
];}
function sampleAdapter(a,b,sa,sb,step){
 const speedA=[a.tangent[0],a.grade,a.tangent[1]],speedB=[b.tangent[0],b.grade,b.tangent[1]];
 const accel=(p,s)=>[-p.tangent[1]*p.curvature*s*s,0,p.tangent[0]*p.curvature*s*s];
 const aa=accel(a,sa),bb=accel(b,sb);
 const c=a.point.map((v,i)=>poly(v,b.point[i],sa*speedA[i],sb*speedB[i],aa[i],bb[i]));
 const chord=[b.point[0]-a.point[0],b.point[2]-a.point[2]],d=Math.hypot(...chord);
 const N=Math.max(64,Math.ceil(Math.max(d,sa,sb)/step));
 let rows=[],maxGrade=0,maxCurvature=0,minForward=Infinity,total=0;
 // Analytic derivatives avoid a coarse chord incorrectly passing a sharp
 // curvature/grade bound. Fine final sampling also drives all ribbon edges.
 for(let i=0;i<=N;i++){
   const t=i/N,[x,y,z]=c.map(k=>evaluate(k,t)),speed=Math.hypot(x[1],z[1]);
   if(speed<1e-7)return null;
   const forward=(x[1]*chord[0]+z[1]*chord[1])/(speed*d);
   minForward=Math.min(minForward,forward);
   maxGrade=Math.max(maxGrade,Math.abs(y[1]/speed));
   maxCurvature=Math.max(maxCurvature,Math.abs(x[1]*z[2]-z[1]*x[2])/speed**3);
   const row=[x[0],y[0],z[0],-z[1]/speed,x[1]/speed,0,lerp(a.left,b.left,ease(t)),lerp(a.right,b.right,ease(t))];
   if(i)total+=run(rows.at(-1),row);
   row[5]=total;rows.push(row);
 }
 // Preserve exact source seam coordinates and widths instead of numerical
 // polynomial endpoint residues. Rounding is for the receipt, not geometry.
 for(const [i,p] of [[0,a],[N,b]]){
   rows[i].splice(0,5,...p.point,-p.tangent[1],p.tangent[0]);
   rows[i][6]=p.left;rows[i][7]=p.right;
 }
 return {rows,length:total,maxGrade,maxCurvature,minForward};
}

export function fitSweetwaterPort(a,b,{minRadius=85,maxGrade=.08,minForward=.05,step=1}={}){
 if(a.lanes!==b.lanes)return {accepted:false,reason:'lane-count mismatch'};
 const d=run(a.point,b.point);
 if(d<10)return {accepted:false,reason:'insufficient transition length'};
 const chord=[(b.point[0]-a.point[0])/d,(b.point[2]-a.point[2])/d];
 if(dot(chord,a.tangent)<=minForward||dot(chord,b.tangent)<=minForward)
   return {accepted:false,reason:'opposing port heading'};
 const factors=[.55,.75,1,1.2,1.5,1.8];
 let best;
 for(const u of factors)for(const v of factors){
   const c=sampleAdapter(a,b,d*u,d*v,Math.max(step,3));
   if(!c)continue;
   const score=Math.max(c.maxCurvature*minRadius,c.maxGrade/maxGrade,
     c.minForward<minForward?2+minForward-c.minForward:0);
   if(!best||score<best.score-1e-9||Math.abs(score-best.score)<1e-9&&c.length<best.length)best={...c,score,u,v};
 }
 if(!best)return {accepted:false,reason:'singular transition'};
 const final=sampleAdapter(a,b,d*best.u,d*best.v,step);
 const accepted=final.maxCurvature<=1/minRadius+1e-9&&final.maxGrade<=maxGrade+1e-9&&final.minForward>=minForward;
 return {...final,accepted,reason:accepted?null:'curvature, grade or forward-progress limit'};
}

// A vertical-only relief for a fitted port whose inner shoulder has a
// faster grade change than the same centre guide. Blend the original
// parameter-space quintic with a quintic in physical arc length. Both have
// the same endpoint height and grade and zero parameter endpoint curvature;
// no plan, normal, lane width, station or endpoint is changed. The convex
// analytical grade bound is retained; the packed physical edge must still
// be independently screened after compaction.
export function easePortVertical(fit,a,b,weight){
 if(!fit.accepted||!(weight>=0&&weight<=1))throw Error('Invalid held vertical relief');
 const first=fit.rows[0],last=fit.rows.at(-1),L=last[5]-first[5];
 const c=poly(first[1],last[1],L*a.grade,L*b.grade,0,0);
 const candidates=[0,1];
 // y''(t)=t(t-1)(20*c5*t-6*c3) for zero endpoint second derivatives.
 if(Math.abs(c[5])>1e-12){
   const t=6*c[3]/(20*c[5]);if(t>0&&t<1)candidates.push(t);
 }
 const arcMax=Math.max(...candidates.map(t=>Math.abs(evaluate(c,t)[1]/L)));
 const rows=fit.rows.map(r=>{const q=r.slice();q[1]=lerp(r[1],evaluate(c,(r[5]-first[5])/L)[0],weight);return q;});
 rows[0][1]=first[1];rows.at(-1)[1]=last[1];
 return {...fit,rows,maxGrade:(1-weight)*fit.maxGrade+weight*arcMax,
   verticalRelief:{weight,originalMaxGrade:fit.maxGrade,arcMaxGrade:arcMax,maxCorrection:Math.max(...rows.map((r,i)=>Math.abs(r[1]-fit.rows[i][1])))}};
}

// The selected external spans predate this review. Candidate cuts are
// restricted to these named stable routes and remain inside their real rows.
// Interior cuts retain the remote part of a road; no changes are made here.
// The additional exit/merge lanes require their own ownership pass; fitting
// a 4-lane core adapter does not silently discard them.
export const SWEETWATER_PORTS=[
 {road:'i5-south-core',end:'start',native:'i5-south-1',boundary:'last'},
 {road:'i5-north-core',end:'end',native:'i5-north-5',boundary:'first'},
 {road:'i5-south-core',end:'end',native:'i5-south-4',boundary:'first'},
 {road:'i5-north-core',end:'start',native:'i5-north-2',boundary:'last'},
 {road:'sr54-east-receiver',end:'end',native:'sr54-east-5',boundary:'first'},
 {road:'sr54-west-approach',end:'start',native:'sr54-west-4',boundary:'last'},
 {road:'e-street-to-sr54-east',end:'start',native:'e-street-north-approach',boundary:'last'},
];

function signedRiverDistance(x,z){
 const f=channelFoot(x,z);
 return (x-f.x)*f.nx+(z-f.z)*f.nz;
}
function edge(p,side){return [p[0]+p[3]*side,p[2]+p[4]*side];}

// Sample the entire pavement ribbon width against the retained river,
// not just its centreline. A port is on dry ground so no new crossing is
// permitted in a transition. The existing channel reserve is 40 m here.
function bankClearance(rows){
 let min=Infinity,low=Infinity,high=-Infinity;
 for(const p of rows)for(const f of [0,.25,.5,.75,1]){
   const [x,z]=edge(p,lerp(-p[6],p[7],f)),d=signedRiverDistance(x,z);
   min=Math.min(min,Math.abs(d));low=Math.min(low,d);high=Math.max(high,d);
 }
 return {minimum: min,crossesRiver:low<=0&&high>=0 || min<40};
}

// Full paved-edge overlap at candidate transition seams. Clip both
// triangulated ribbons with interpolated elevations, not radius buffers.
function triangles(rows){
 const sides=p=>[-p[6],p[7]].map(d=>[p[0]+p[3]*d,p[1],p[2]+p[4]*d]);
 const pairs=rows.map(sides),cross=(a,b,c)=>(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);
 return pairs.slice(1).flatMap(([c,d],i)=>{
   const [a,b]=pairs[i];
   return [[a,c,b],[b,c,d]].map(t=>{
     if(cross(...t)<0)t.reverse();
     return {t,box:[Math.min(...t.map(p=>p[0])),Math.min(...t.map(p=>p[2])),
       Math.max(...t.map(p=>p[0])),Math.max(...t.map(p=>p[2]))]};
   });
 });
}
const cross=(a,b,c)=>(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);
function height(t,p){
 const [a,b,c]=t,det=cross(a,b,c);
 return a[1]+((b[1]-a[1])*cross(a,p,c)+(c[1]-a[1])*cross(a,b,p))/det;
}
export function portRibbonOverlap(a,b,clearance=5.95){
 return ribbonIntersection(a,b,clearance,clearance,false);
}
// Direction-specific clearance, using exactly the same clipped paved
// triangles as the road/road test. A crossing through either surface
// counts as a conflict even when its extreme heights look safe.
export function portRibbonClearance(a,b,{aOverB,bOverA}){
 if(!Number.isFinite(aOverB)||!Number.isFinite(bOverA)||aOverB<=0||bOverA<=0)
   throw Error('Invalid directional ribbon clearance');
 return ribbonIntersection(a,b,aOverB,bOverA,true);
}
function ribbonIntersection(a,b,aOverB,bOverA,signed){
 let area=0,conflictArea=0,minGap=Infinity,minSigned=Infinity,maxSigned=-Infinity;
 const result=()=>({area,conflictArea,minGap:Number.isFinite(minGap)?minGap:null,
   ...(signed?{minSigned:Number.isFinite(minSigned)?minSigned:null,maxSigned:Number.isFinite(maxSigned)?maxSigned:null}:{})});
 const bounds=rows=>rows.reduce((q,p)=>{
   const r=Math.max(p[6],p[7]);return [Math.min(q[0],p[0]-r),Math.min(q[1],p[2]-r),
     Math.max(q[2],p[0]+r),Math.max(q[3],p[2]+r)];
 },[Infinity,Infinity,-Infinity,-Infinity]);
 const ab=bounds(a),bb=bounds(b);
 if(ab[0]>=bb[2]||ab[1]>=bb[3]||bb[0]>=ab[2]||bb[1]>=ab[3])return result();
 const bt=triangles(b);
 for(const {t,box} of triangles(a))for(const {t:u,box:v} of bt){
   if(v[0]>=box[2]||v[1]>=box[3]||box[0]>=v[2]||box[1]>=v[3])continue;
   if(Math.abs(cross(...t))<1e-9||Math.abs(cross(...u))<1e-9)continue;
   let poly=t.slice();
   for(let i=0;i<3&&poly.length;i++){
     const p=u[i],q=u[(i+1)%3],out=[];
     let w=poly.at(-1),dw=cross(p,q,w);
     for(const z of poly){
       const dz=cross(p,q,z);
       if((dw>=0)!==(dz>=0))out.push(w.map((x,k)=>lerp(x,z[k],dw/(dw-dz))));
       if(dz>=0)out.push(z);
       w=z;dw=dz;
     }
     poly=out;
   }
   if(poly.length<3)continue;
   const pa=Math.abs(poly.reduce((n,p,i)=>n+p[0]*poly[(i+1)%poly.length][2]-p[2]*poly[(i+1)%poly.length][0],0))/2;
   if(pa<1e-8)continue;
   const d=poly.map(p=>p[1]-height(u,p)),lo=Math.min(...d),hi=Math.max(...d);
   const gap=lo<=0&&hi>=0?0:Math.min(Math.abs(lo),Math.abs(hi));
   area+=pa;minGap=Math.min(minGap,gap);
   minSigned=Math.min(minSigned,lo);maxSigned=Math.max(maxSigned,hi);
   if(signed?lo<aOverB&&hi>-bOverA:gap<aOverB)conflictArea+=pa;
 }
 return result();
}

// Fit both north mouths together. The common derivative magnitudes keep
// the two carriageways following the same sweep instead of independent
// "best" curves crossing the median. Opposite traffic order swaps the
// two handles. No common centerline scaling or lane-width compression.
export function fitNorthSweetwaterPair(nativeRoads,projected,{minRadius=85,maxGrade=.08}={}){
 const native=new Map(nativeRoads.map(r=>[r.id,r])),ref=new Map(projected.map(r=>[r.id,r]));
 const a=native.get('i5-south-1'),b=native.get('i5-north-5');
 const end=ribbonPort(ref.get('i5-south-core'),0),start=ribbonPort(ref.get('i5-north-core'),ref.get('i5-north-core').rows.length-1);
 let best=null,tried=0;
 for(let i=a.rows.length-2;i>0;i--){
   const p=ribbonPort(a,i);
   for(let j=1;j<b.rows.length-1;j++){
     const q=ribbonPort(b,j),delta=[q.point[0]-p.point[0],q.point[2]-p.point[2]];
     if(Math.abs(dot(delta,p.tangent))>3||Math.hypot(...delta)>32||Math.hypot(...delta)<18||
       dot(p.tangent,q.tangent)>-.995)continue;
     const distance=(run(p.point,end.point)+run(start.point,q.point))/2;
     if(distance<10||distance>350)continue;
     if(best&&distance>best.distance+15)continue;
     for(const u of [.75,1,1.2,1.5,1.8])for(const v of [.75,1,1.2,1.5,1.8]){
       tried++;
       const south=sampleAdapter(p,end,distance*u,distance*v,4),north=sampleAdapter(start,q,distance*v,distance*u,4);
       if(!south||!north)continue;
       const valid=c=>c.maxCurvature<=1/minRadius&&c.maxGrade<=maxGrade&&c.minForward>=.05;
       if(!valid(south)||!valid(north)||bankClearance(south.rows).crossesRiver||bankClearance(north.rows).crossesRiver)continue;
       if(portRibbonOverlap(south.rows,north.rows).area>1e-4)continue;
       // Re-check the actual 1 m endpoint-aligned geometry before keeping.
       const ss=sampleAdapter(p,end,distance*u,distance*v,1),nn=sampleAdapter(start,q,distance*v,distance*u,1);
       const southRiver=bankClearance(ss.rows),northRiver=bankClearance(nn.rows);
       if(!valid(ss)||!valid(nn)||southRiver.crossesRiver||northRiver.crossesRiver||
         portRibbonOverlap(ss.rows,nn.rows).area>1e-4)continue;
       const score=ss.length+nn.length;
       if(!best||score<best.score)best={south:{port:p,...ss,river:southRiver},north:{port:q,...nn,river:northRiver},score,distance};
     }
   }
 }
 // Exclude only the superseded four-lane portions and the existing
 // aux/merge run explicitly inside the northern replacement boundary.
 // Retained streets and unrelated roads are never moved by this audit.
 const retainedConflicts=[],coreConflicts=[];
 if(best){
   const retained=nativeRoads.flatMap(r=>{
     if(r.id===a.id)return [{...r,rows:r.rows.slice(0,best.south.port.index+1)}];
     if(r.id===b.id)return [{...r,rows:r.rows.slice(best.north.port.index)}];
     if(['i5-south-approach','i5-north-5-merge','i5-north-5-taper'].includes(r.id))return [];
     return [r];
   });
   for(const [direction,candidate] of [['south',best.south],['north',best.north]]){
     for(const [list,conflicts] of [[retained,retainedConflicts],[projected,coreConflicts]])for(const r of list){
       const hit=portRibbonOverlap(candidate.rows,r.rows);
       if(hit.conflictArea>1e-3)conflicts.push({direction,roadId:r.id,...hit});
     }
   }
 }
 return {selected:best,tried,retainedConflicts,coreConflicts};
}

export function auditSweetwaterRegionalPorts(nativeRoads,plan=buildSweetwaterReferencePlan()){
 const projected=projectSweetwaterReferencePlan(plan),reference=new Map(projected.map(r=>[r.id,r])),
   native=new Map(nativeRoads.map(r=>[r.id,r]));
 const candidates=SWEETWATER_PORTS.map(spec=>{
   const road=reference.get(spec.road),target=native.get(spec.native);
   if(!road||!target)throw Error('Missing Sweetwater port '+spec.road+' / '+spec.native);
   const local=ribbonPort(road,spec.end==='start'?0:road.rows.length-1);
   const index=spec.boundary==='first'?1:target.rows.length-2;
   // Prefer the nearest retained legal cut, scanning in traffic order from
   // its boundary. Do not trim beyond the named span (e.g. H Street or 805).
   const cuts=spec.boundary==='first'?Array.from({length:target.rows.length-2},(_,i)=>i+1):
      Array.from({length:target.rows.length-2},(_,i)=>target.rows.length-2-i);
   let best,nearest,bestRejected;
   for(const i of cuts){
     const p=ribbonPort(target,i),fit=spec.end==='start'?fitSweetwaterPort(p,local):fitSweetwaterPort(local,p);
     const reported={port:p,...fit};
     if(fit.rows)reported.river=bankClearance(fit.rows);
     if(i===index)nearest=reported;
     if(fit.rows&&(!bestRejected||Math.max(fit.maxCurvature*85,fit.maxGrade/.08,fit.minForward<.05?2:0)
         <Math.max(bestRejected.maxCurvature*85,bestRejected.maxGrade/.08,bestRejected.minForward<.05?2:0)))bestRejected=reported;
     if(fit.accepted && !reported.river.crossesRiver){best=reported;break;}
   }
   return {...spec,local,nearest,bestRejected:bestRejected??null,selected:best??null};
 });
 const {origin:[ox,oz],east:[ex,ez],south:[sx,sz]}=plan.localFrame;
 const world=(x,z)=>[ox+ex*x+sx*z,oz+ez*x+sz*z];
 const riverOffsets=Array.from({length:13},(_,i)=>{
   const x=-50+50*i,[wx,wz]=world(x,plan.river.centerZ);
   return {station:x,distance:channelFoot(wx,wz).distance};
 });
 // Measure the reference's nominal straight rail against the retained
 // Blue Line reservation rather than trusting the schematic local x.
 const railOffsets=riverRailReservation.map(([x,y,z])=>{
   const localX=(x-ox)*ex+(z-oz)*ez,localZ=(x-ox)*sx+(z-oz)*sz;
   return {z:localZ,offset:localX-plan.rail.x,elevation:y};
 }).filter(p=>Math.abs(p.z)<320);
 const missingMovementRoads=['ramp-i5-e-street','ramp-sr54-e-street','ramp-e-street-signal','e-street-to-i5-north']
   .filter(id=>native.has(id)&&!reference.has(id));
 const transitionConflicts=[];
 for(let i=0;i<candidates.length;i++)for(let j=i+1;j<candidates.length;j++){
   const a=candidates[i],b=candidates[j];
   if(!a.selected||!b.selected)continue;
   const hit=portRibbonOverlap(a.selected.rows,b.selected.rows);
   if(hit.conflictArea>1e-4)transitionConflicts.push({a:a.local.roadId,b:b.local.roadId,...hit});
 }
 // Group count at the I-5 boundaries differs from a four-lane core.
 // Three of these branches leave at the same port plane; the northbound
 // exit to SR-54 opens earlier inside the frame. Preserve all lanes when
 // a subsequent pass fits a common auxiliary lane / gore transition.
 const compoundPorts=[
   {core:'i5-south-core',end:'start',branch:'ramp-i5-sr54-2',branchEnd:'start'},
   {core:'i5-north-core',end:'end',branch:'ramp-i5-sr54-3',branchEnd:'end'},
   {core:'i5-south-core',end:'end',branch:'ramp-i5-sr54-4',branchEnd:'end'},
   {core:'i5-north-core',end:'start',branch:'ramp-i5-sr54-1',branchEnd:'start'},
 ].map(p=>{
   const ar=reference.get(p.core),br=reference.get(p.branch),
     a=ar.rows.at(p.end==='start'?0:-1),b=br.rows.at(p.branchEnd==='start'?0:-1);
   const delta=[b[0]-a[0],b[2]-a[2]],t=[a[4],-a[3]],n=[a[3],a[4]],
     lateral=dot(delta,n),along=dot(delta,t),lanes=ar.lanes.forward+br.lanes.forward;
   return {...p,lanes,lateral,along,travelEdgeGap:Math.abs(lateral)-lanes*plan.laneWidth/2,
     heightDifference:b[1]-a[1]};
 });
 const coordinatedNorth=fitNorthSweetwaterPair(nativeRoads,projected);
 return {candidates,coordinatedNorth,transitionConflicts,compoundPorts,riverOffsets,railOffsets,channelPointCount:sweetwaterChannel.length,missingMovementRoads,
   activation:false};
}
