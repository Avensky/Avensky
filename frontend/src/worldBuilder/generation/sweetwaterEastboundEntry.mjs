// Held regional alternative for the remaining eastbound I-805 entry.
// This longer right-hand loop preserves the real entry direction and
// the previously fitted NB exit. It is NOT an accepted visual match.
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {buildSweetwaterRegionalWaterway} from './sweetwaterRegionalWaterway.mjs';
import {buildSweetwaterEasternAdapters,retainedGuides} from './sweetwaterEasternAdapters.mjs';
import {buildSweetwaterEastboundExit,section,guide,pathReceipt,probeGuides,fitReceipt,sourceScreen} from './sweetwaterEastboundExit.mjs';
import {ribbonPort,fitSweetwaterPort} from './sweetwaterRegionalPorts.mjs';
import {buildRoadEarthworkProfiles,clipEarthworkHeight} from './roadEarthworkProfiles.mjs';
import {validateTerrain} from '../document/terrainGrid.ts';

const w=3.65,h=w/2,half=2*w,common='swr-east-carriageway',id='ramp-i805-sr54-3';
const cut=11,mergeIndex=208,shoulderLength=55,taperLength=75;
const ease=t=>(t=Math.max(0,Math.min(1,t)),t*t*t*(10+t*(-15+6*t)));
const lane=i=>(i-1.5)*w;
const node=(r,i,l)=>r+':lane-'+l+'@'+i;
const point=(r,d=0)=>[r[0]+r[3]*d,r[1],r[2]+r[4]*d];
const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
// Game-meter local waypoints of the provisional right-loop candidate,
// selected against unchanged native roads and the preceding fitted exit.
// No satellite fit is asserted for this larger regional loop.
const waypoints=[
 {x:360,z:130,y:23,heading:180,curvature:.021,grade:.035},
 {x:275,z:80,y:23,heading:-90,curvature:.021,grade:0},
 {x:370,z:20,y:23.5,heading:-25,curvature:0,grade:-.035},
];
function localPort(frame,q){
 const {origin:[ox,oz],east:[ex,ez],south:[sx,sz]}=frame,t=q.heading*Math.PI/180,x=Math.cos(t),z=Math.sin(t);
 return {point:[ox+q.x*ex+q.z*sx,q.y,oz+q.x*ez+q.z*sz],tangent:[ex*x+sx*z,ez*x+sz*z],
   curvature:q.curvature,grade:q.grade,lanes:1,left:3.2,right:3.2};
}
function receivingPort(q){
 const d=half+h,n=[-q.tangent[1],q.tangent[0]],f=1-q.curvature*d;
 if(f<=0)throw Error('Receiving lane offset folds');
 return {...q,point:[q.point[0]+n[0]*d,q.point[1],q.point[2]+n[1]*d],
   curvature:q.curvature/f,grade:q.grade/f,lanes:1,left:h,right:h+3};
}
const openSpan=(part)=>({roadId:part.roadId,range:{kind:'bridge',from:part.rows[0][5],to:part.rows.at(-1)[5]},rows:part.rows});

export function buildSweetwaterEastboundEntry(nativeRoads,plan=buildSweetwaterReferencePlan(),waterway=buildSweetwaterRegionalWaterway(plan),
 bank=buildSweetwaterEasternAdapters(nativeRoads,plan,waterway),parent=buildSweetwaterEastboundExit(nativeRoads,plan,waterway,bank)){
 const native=nativeRoads.find(r=>r.id===id),carrier={id:common,lanes:{forward:4,backward:0},rows:parent.carrier.rows},
   port=ribbonPort(carrier,mergeIndex),receiving=receivingPort(port);
 if(parent.carrier.length-port.station<taperLength)throw Error('Insufficient full-lane merge taper');
 const ports=[ribbonPort(native,cut),...waypoints.map(q=>localPort(plan.localFrame,q)),receiving];
 const fits=ports.slice(0,-1).map((a,i)=>{
   const f=fitSweetwaterPort(a,ports[i+1],{minRadius:45,maxGrade:.08});
   if(!f.accepted)throw Error('Held regional entry loop segment invalid: '+i+' '+f.reason);
   return f;
 });
 const loop=fits.map((f,i)=>section(id,'right-loop-'+i,f.rows));
 const seam=port.station,pre=parent.through.filter(r=>r[5]<=seam).map(r=>[...r.slice(0,7),Math.min(r[7],half+3*ease((seam-r[5])/shoulderLength))]),
   post=parent.through.filter(r=>r[5]>=seam).map(r=>[...r.slice(0,7),half+3+w*(1-ease((r[5]-seam)/taperLength))]);
 const openIndex=pre.findIndex(r=>r[5]===parent.reservation.from);
 if(openIndex<2||pre.length-openIndex<2)throw Error('Lost parent open crossing reserve');
 const dry=section(common,'before-entry-dry',pre.slice(0,openIndex+1)),open=section(common,'before-entry-open',pre.slice(openIndex)),
   merge=section(common,'entry-merge-open',post),throughParts=[dry,open,merge],
   unchanged=parent.parts.filter(p=>!p.id.includes('swr-east-carriageway-through-')),
   parts=[...unchanged,...throughParts,...loop];
 const retainedRows=native.rows.slice(0,cut+1),retained=nativeRoads.flatMap(r=>
   r.id===id?[{...r,rows:retainedRows}]:r.id===parent.exit.id?[{...r,rows:parent.exit.retainedRows}]:
   r.id===parent.native.id?[{...r,rows:parent.retainedRows}]:r.id===parent.west.native.id?[{...r,rows:parent.west.retainedRows}]:
   bank.supersededRoads.includes(r.id)?[]:[r]);
 const core=projectSweetwaterReferencePlan(plan).filter(r=>!['sr54-west-approach','sr54-east-receiver'].includes(r.id)).map(r=>{
   const t=parent.incoming.find(v=>v.road.id===r.id),west=parent.west.tails.find(v=>v.road.id===r.id);
   return t?{...r,rows:r.rows.slice(0,t.cut+1)}:west?west.road:r;
 });
 const raw=sourceScreen(parts,retained,core,waterway,false),fitted=sourceScreen(parts,retained,core,waterway,true);

 // Keep all four through lanes; open a separate right receiving lane
 // then merge it over the final 80.89 m without narrowing a travel lane.
 const retainedGuid=retainedGuides(native,1,cut)[0],newGuides=[],owners=new Map();
 for(const [i,p] of loop.entries()){
   const from=i===0?retainedGuid.to:id+':join-'+i,
     to=i===loop.length-1?node(common,mergeIndex,4):id+':join-'+(i+1);
   const g=guide(p.id,from,to,p.rows,0,0);
   newGuides.push(g);owners.set(g.id,[p.pavement.object]);
 }
 for(let i=0;i<4;i++){
   const a=guide(common+'-pre-entry-'+i,node(common,parent.dispatch,i),node(common,mergeIndex,i),pre,lane(i),lane(i)),
     b=guide(common+'-post-entry-'+i,node(common,mergeIndex,i),node(parent.native.id,parent.nativeCut,i),post,lane(i),lane(i));
   newGuides.push(a,b);owners.set(a.id,[dry.pavement.object,open.pavement.object]);owners.set(b.id,[merge.pavement.object]);
 }
 const taper=guide(common+'-entry-taper',node(common,mergeIndex,4),node(parent.native.id,parent.nativeCut,3),post,half+h,lane(3),'entry-taper');
 newGuides.push(taper);owners.set(taper.id,[merge.pavement.object]);
 const allGuides=[...parent.allGuides.filter(g=>!g.id.startsWith(common+'-native-')),retainedGuid,...newGuides];
 // At stacked crossings a global top-surface lookup is not a valid
 // lower-road contact measurement. Probe each guide on its OWN packed
 // road level; separate full ribbon intersection screens test vertical gaps.
 let probes=0,missing=0,maxHeightError=0;
 for(const g of newGuides){
   const r=probeGuides([g],owners.get(g.id));probes+=r.probes;missing+=r.missing;maxHeightError=Math.max(maxHeightError,r.maxHeightError);
 }
 // Parent incoming dry ends/exit and dry through segment retain fill.
 // The new loop is wholly reserved open, conservatively, until its
 // actual elevated spans and support/terrain ownership are resolved.
 const fillParts=[...unchanged,dry],reservations=parent.fill.reservations;
 const fill=buildRoadEarthworkProfiles(fillParts.map(p=>({id:p.id,rows:p.rows,structure:[{kind:'embankment',from:p.rows[0][5],to:p.rows.at(-1)[5]}]})),{reservations,sectionStep:2.5});
 fill.openSpans.push(openSpan(open),openSpan(merge));
 // An upper loop crosses a lower, supported carriageway. Do NOT send
 // its open reservations to the old base-restoring raster pass: that
 // would erase the lower road's support. Keep these as explicit pending
 // layered-ownership reservations; no loop earthwork is emitted.
 const deferredOpenSpans=loop.map(openSpan);
 const boundary=(part,side)=>({part:part.id,side,points:part.pavement.rows.map(r=>point(r,side<0?-r[6]:r[7]))});
 const exteriorEdges=[...parent.exteriorEdges.filter(e=>unchanged.some(p=>p.id===e.part)),
  ...throughParts.map(p=>boundary(p,-1)),boundary(merge,1),
  ...loop.map(p=>boundary(p,1)),...loop.slice(0,-1).map(p=>boundary(p,-1))];
 const clipFillHeight=(x,z,y)=>waterway.capTerrain(x,z,clipEarthworkHeight(x,z,y,reservations));
 const before=pre.at(-1),after=post[0],tip=loop.at(-1).rows.at(-1),seams={
   receivingInner:gap(point(before,before[7]),point(tip,-tip[6])),
   receivingLeft:gap(point(before,-before[6]),point(after,-after[6])),
   receivingRight:gap(point(tip,tip[7]),point(after,after[7])),
   nativeLeft:gap(point(post.at(-1),-post.at(-1)[6]),point(parent.retainedRows[0],-parent.retainedRows[0][6])),
   nativeRight:gap(point(post.at(-1),post.at(-1)[7]),point(parent.retainedRows[0],parent.retainedRows[0][7])),
   prefixLeft:gap(point(retainedRows.at(-1),-retainedRows.at(-1)[6]),point(loop[0].rows[0],-loop[0].rows[0][6])),
   prefixRight:gap(point(retainedRows.at(-1),retainedRows.at(-1)[7]),point(loop[0].rows[0],loop[0].rows[0][7])),
 };
 for(let i=1;i<loop.length;i++)for(const side of [-1,1]){
   const a=loop[i-1].rows.at(-1),b=loop[i].rows[0],k=side<0?6:7;
   seams['loop-'+i+'-'+side]=gap(point(a,side*a[k]),point(b,side*b[k]));
 }
 const replacementLength=fits.reduce((n,f)=>n+f.length,0),originalTailLength=native.rows.at(-2)[5]-native.rows[cut][5];
 // Keep the length expansion visible; this is a regional alternative
 // that still needs review against the intended visual footprint.
 return {activation:false,geometryReviewPending:['expanded regional loop footprint and stacked crossing supports','retained native entry transition and actual steering','regional object and terrain ownership'],parent,entry:{id,from:native.from,originalTo:native.to,to:common+':entry',cut,retainedRows,retainedGuide:retainedGuid,
   waypoints,fits,loop,replacementLength,originalTailLength},mergeIndex,shoulderLength,taperLength,pre,post,parts,newGuides,allGuides,taper,
   raw,fitted,seams,fill,deferredOpenSpans,exteriorEdges,clipFillHeight,missingMovements:parent.missingMovements.filter(m=>m.roadId!==id),
   receipt:{mergeStation:seam,actualTaperLength:post.at(-1)[5]-seam,
     loop:fits.map(fitReceipt),taper:pathReceipt(taper),contact:{probes,missing,maxHeightError},
     triangles:parts.reduce((n,p)=>n+validateTerrain(p.pavement.object.terrain),0)}};
}
