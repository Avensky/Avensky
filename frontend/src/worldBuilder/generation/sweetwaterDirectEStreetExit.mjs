// Held I-5 S -> E Street direct exit, the first feeder of the downstream
// braid. Keep all four reference through-lane centers and both river bridge
// boundaries. The high flyover's exit and return still need a joint fit;
// this candidate owns no installed object, fill, guardrail or navigation ID.
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {buildSweetwaterRegionalWaterway} from './sweetwaterRegionalWaterway.mjs';
import {buildSweetwaterEasternAdapters,bikeRibbon,completeWaterway} from './sweetwaterEasternAdapters.mjs';
import {buildSweetwaterEastboundEntry} from './sweetwaterEastboundEntry.mjs';
import {buildSweetwaterRegionalRail} from './sweetwaterRegionalRail.mjs';
import {buildSweetwaterEStreetPremerge} from './sweetwaterEStreetPremerge.mjs';
import {buildSweetwaterSouthernNorthbound} from './sweetwaterSouthernNorthbound.mjs';
import {buildSweetwaterSouthernSouthbound} from './sweetwaterSouthernSouthbound.mjs';
import {buildSweetwaterNorthernAuxiliaries} from './sweetwaterNorthernAuxiliaries.mjs';
import {section,guide,pathReceipt,probeGuides,fitReceipt} from './sweetwaterEastboundExit.mjs';
import {ribbonPort,fitSweetwaterPort,portRibbonOverlap,portRibbonClearance} from './sweetwaterRegionalPorts.mjs';
import {validateTerrain} from '../document/terrainGrid.ts';

const w=3.65,h=w/2,half=2*w,coreId='i5-south-core',signalId='ramp-e-street-signal';
const forkIndex=310,open1=120,full1=210,open2=210,full2=280;
const lane=i=>(i-1.5)*w,localLane=i=>(i-.5)*w;
const at=(r,d=0)=>[r[0]+r[3]*d,r[1],r[2]+r[4]*d];
const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const seam=(a,d,b,e)=>gap(at(a,d),at(b,e));
const node=(id,i,l)=>id+':lane-'+l+'@'+i;
const ease=t=>(t=Math.max(0,Math.min(1,t)),t*t*t*(10+t*(-15+6*t)));
const checked=(f,id)=>{if(!f.accepted)throw Error('Held direct E Street fit invalid: '+id+' '+f.reason);return f;};
function offsetPort(p){
 const d=3*w,factor=1-p.curvature*d,n=[-p.tangent[1],p.tangent[0]];
 if(factor<=0)throw Error('Direct E Street exit offset folds');
 return {...p,point:[p.point[0]+n[0]*d,p.point[1],p.point[2]+n[1]*d],curvature:p.curvature/factor,
   grade:p.grade/factor,lanes:2,left:w,right:w+3};
}
function intermediate(plan){
 const {origin:[ox,oz],east:[ex,ez],south:[sx,sz]}=plan.localFrame;
 // A real two-stage separation, not a single straight socket-to-signal
 // connection through the through-lane envelope. At this dry-side knot
 // the branch is 20 m west of the SB datum; its grade remains continuous.
 const x=-32,y=7.7,z=105;
 return {point:[ox+x*ex+z*sx,y,oz+x*ez+z*sz],tangent:[sx,sz],curvature:0,grade:.07,lanes:2,left:w,right:w+3};
}
function siteZ(plan,r){
 const {origin:[ox,oz],south:[sx,sz]}=plan.localFrame;
 return (r[0]-ox)*sx+(r[2]-oz)*sz;
}
const window=(rows,a,b)=>rows.filter(r=>r[5]>=a-1e-8&&r[5]<=b+1e-8);

export function buildSweetwaterDirectEStreetExit(nativeRoads,plan=buildSweetwaterReferencePlan(),
 water=buildSweetwaterRegionalWaterway(plan),bank=buildSweetwaterEasternAdapters(nativeRoads,plan,water),
 entry=buildSweetwaterEastboundEntry(nativeRoads,plan,water,bank),rail=buildSweetwaterRegionalRail(nativeRoads,plan,water,bank,entry),
 pre=buildSweetwaterEStreetPremerge(nativeRoads,plan,water,bank,entry,rail),
 nb=buildSweetwaterSouthernNorthbound(nativeRoads,plan,water,bank,entry,rail,pre),
 sb=buildSweetwaterSouthernSouthbound(nativeRoads,plan,water,bank,entry,rail,pre,nb),
 north=buildSweetwaterNorthernAuxiliaries(nativeRoads,plan)){
 const native=new Map(nativeRoads.map(r=>[r.id,r])),ref=projectSweetwaterReferencePlan(plan),core=sb.core,
   signalRoad=native.get(signalId),signal=ribbonPort(signalRoad,1),fork=ribbonPort(core,forkIndex),
   source=offsetPort(fork),mid=intermediate(plan),f=checked(fitSweetwaterPort(source,mid,{minRadius:45,maxGrade:.08}),'diverge below flyover'),
   g=checked(fitSweetwaterPort(mid,signal,{minRadius:45,maxGrade:.08}),'eased upper signal approach');
 const [bridge]=core.structure.filter(p=>p.kind==='bridge'),
   bridgeStart=core.rows.findIndex(r=>Math.abs(r[5]-bridge.from)<1e-8),
   bridgeEnd=core.rows.findIndex(r=>Math.abs(r[5]-bridge.to)<1e-8);
 if(!(full2<bridgeStart&&bridgeStart<forkIndex&&forkIndex<bridgeEnd&&bridgeEnd<sb.coreCut))throw Error('SB bridge/fork boundaries changed');
 const approachRows=core.rows.slice(0,forkIndex+1).map(r=>[
   ...r.slice(0,7),r[7]+w*ease((r[5]-open1)/(full1-open1))+w*ease((r[5]-open2)/(full2-open2))+
     (half+3-r[7])*ease((r[5]-(fork.station-60))/60)]);
 const throughRows=core.rows.slice(forkIndex,sb.coreCut+1).map(r=>[
   ...r.slice(0,7),half+(r[7]-half)*ease((siteZ(plan,r)+5)/90)]);
 // The inside direct branch shoulder opens only as the branch separates.
 // The right two full-width travel lanes and outer recovery shoulder
 // remain unchanged; the inner shoulder reaches 3 m by the mid knot.
 const directRows=[...f.rows,...g.rows.slice(1).map(r=>[...r.slice(0,5),r[5]+f.length,...r.slice(6)])].map(r=>[
   ...r.slice(0,6),w+3*ease((siteZ(plan,r)+5)/90),r[7]]);
 approachRows.at(-1)[7]=4*w+3;throughRows[0][7]=half;
 throughRows.at(-1)[7]=sb.start.right;
 directRows[0][6]=source.left;directRows.at(-1)[6]=signal.left;
 const make=(name,kind,rows,tolerance)=>({...section('swr-sb-e-street',name,rows,tolerance),structure:kind,fillAllowed:false});
 // Only the original river boundaries are used for I-5. The short 3 m
 // pre-fork widened bridge and through span have one pavement owner each.
 // Both halves of the independent feeder reserve open structure, including
 // the pending high return crossing. Do not extrapolate fill at its dry end.
 const approach=[
   make('approach-dry','embankment-candidate',approachRows.slice(0,bridgeStart+1),{preserveHead:12}),
   make('approach-bridge','bridge',approachRows.slice(bridgeStart))],
   through=[
   make('through-bridge','bridge',throughRows.slice(0,bridgeEnd-forkIndex+1),{preserveHead:12}),
   make('through-dry','embankment-candidate',throughRows.slice(bridgeEnd-forkIndex))],
   direct=[make('direct-river','bridge-reservation',directRows.slice(0,f.rows.length),{preserveHead:12}),
   make('direct-upper','bridge-reservation',directRows.slice(f.rows.length-1))],
   parts=[...approach,...through,...direct],signalEnd=signalRoad.rows.length-2,
   retainedSignalRows=signalRoad.rows.slice(1,signalEnd+1),retainedSignal=section(signalId,'retained-window',retainedSignalRows);
 const guides=[],owners=[],knot=[0,40,80,open1,165,full1,245,full2,forkIndex],
   forkNode=i=>'swr-sb-e-fork:lane-'+i,
   kNode=(k,i)=>k===0?node(coreId,0,i):k===knot.length-1?forkNode(i):'swr-sb-e-aux:lane-'+i+'@'+knot[k];
 const add=(id,from,to,rows,a,b,kind,owner)=>{guides.push(guide(id,from,to,rows,a,b,kind));owners.push(owner);};
 for(let k=0;k<knot.length-1;k++){
   const rows=window(approachRows,knot[k],knot[k+1]),count=knot[k]>=full2?6:knot[k]>=full1?5:4;
   for(let i=0;i<count;i++){
     add('swr-sb-e-aux-'+k+'-'+i,kNode(k,i),kNode(k+1,i),rows,lane(i),lane(i),'travel',approach);
     if(knot[k+1]-knot[k]>=40)for(const j of [i-1,i+1].filter(j=>j>=0&&j<count))
       add('swr-sb-e-aux-change-'+k+'-'+i+'-'+j,kNode(k,i),kNode(k+1,j),rows,lane(i),lane(j),'lane-change',approach);
   }
 }
 for(const [l,start,end] of [[4,open1,full1],[5,open2,full2]])add('swr-sb-e-opening-'+l,
   kNode(knot.indexOf(start),l-1),kNode(knot.indexOf(end),l),window(approachRows,start,end),lane(l-1),lane(l),'taper',approach);
 for(let i=0;i<4;i++){
   add('swr-sb-e-through-'+i,forkNode(i),node(coreId,sb.coreCut,i),throughRows,lane(i),lane(i),'travel',through);
 }
 for(let i=0;i<2;i++){
   for(let j=0;j<2;j++){
     add('swr-sb-e-direct-'+i+'-'+j,forkNode(i+4),'swr-sb-e-mid:lane-'+j,direct[0].rows,localLane(i),localLane(j),i===j?'travel':'lane-change',[direct[0]]);
     add('swr-sb-e-upper-'+i+'-'+j,'swr-sb-e-mid:lane-'+i,node(signalId,1,j),direct[1].rows,localLane(i),localLane(j),i===j?'travel':'lane-change',[direct[1]]);
   }
   add('swr-sb-e-signal-'+i,node(signalId,1,i),node(signalId,signalEnd,i),retainedSignalRows,localLane(i),localLane(i),'travel',[retainedSignal]);
 }
 // The older northern adapter used unstationed mouth IDs. Normalize
 // its outgoing core/low-flyover nodes once into the graph's real row-0
 // IDs, without editing or duplicating either original guide geometry.
 const aliases=new Map([...Array.from({length:4},(_,i)=>[coreId+':'+i,node(coreId,0,i)]),
   ...Array.from({length:2},(_,i)=>['ramp-i5-sr54-2:'+i,node('ramp-i5-sr54-2',0,i)])]);
 const northGuides=north.south.laneGuides.map(g=>({...g,to:aliases.get(g.to)??g.to})),
   allGuides=[...northGuides,...sb.allGuides,...guides],
   contacts=guides.map((g,i)=>({id:g.id,...probeGuides([g],owners[i].map(p=>p.pavement.object)),...pathReceipt(g)}));
 const nodeSeams=[...aliases.values()].map(id=>{
   const arrivals=northGuides.filter(g=>g.to===id),departures=[...sb.allGuides,...guides].filter(g=>g.from===id);
   if(!arrivals.length||!departures.length)throw Error('Unconnected northern mouth '+id);
   return {id,maxGap:Math.max(...arrivals.flatMap(a=>departures.map(d=>gap(a.points.at(-1).point,d.points[0].point))))};
 });
 const ar=approachRows.at(-1),tr=throughRows[0],dr=directRows[0],last=directRows.at(-1);
 const seams={forkLeft:seam(ar,-ar[6],tr,-tr[6]),forkInner:seam(tr,half,dr,-w),forkRight:seam(ar,ar[7],dr,dr[7]),
   approachBridge:gap(approach[0].rows.at(-1),approach[1].rows[0]),
   throughBridge:gap(through[0].rows.at(-1),through[1].rows[0]),
   mid:gap(direct[0].rows.at(-1),direct[1].rows[0]),
   signalLeft:seam(last,-last[6],signalRoad.rows[1],-signal.left),signalRight:seam(last,last[7],signalRoad.rows[1],signal.right),
   sbLeft:seam(throughRows.at(-1),-throughRows.at(-1)[6],sb.approach.rows[0],-sb.start.left),
   sbRight:seam(throughRows.at(-1),throughRows.at(-1)[7],sb.approach.rows[0],sb.start.right)};
 // Prospective replacement boundary is explicit; retain the real native
 // signal roadway and street junction. Do not silently discard the high
 // branch/landing or claim the legacy overlap has gone away.
 const superseded=new Set([...bank.supersededRoads,entry.entry.id,entry.parent.exit.id,...pre.superseded,
   'i5-north-3','i5-north-4','i5-north-4-after-e-merge','i5-north-5-merge','i5-north-5-taper','i5-south-approach']);
 const pendingIds=new Set(['i5-south-2','i5-south-e-approach','i5-south-braid','i5-south-3','i5-south-taper',
   'ramp-sr54-i5-landing','ramp-sr54-e-street','ramp-i5-e-street']);
 const protectedRoads=nativeRoads.flatMap(r=>{
   if(r.id===signalId)return [{...r,rows:r.rows.slice(1)}];
   if(r.id==='i5-south-4')return [{...r,rows:sb.oldMain}];
   if(r.id==='ramp-h-i5-off-s')return [{...r,rows:sb.oldH}];
   if(r.id==='i5-north-2')return [{...r,rows:nb.oldMain}];
   if(r.id==='ramp-h-i5-on-n')return [{...r,rows:nb.oldH}];
   if(r.id==='e-street-to-i5-north')return [{...r,rows:pre.retainedNBRows}];
   if(r.id===entry.entry.id)return [{...r,rows:entry.entry.retainedRows}];
   if(r.id===entry.parent.exit.id)return [{...r,rows:entry.parent.exit.retainedRows}];
   if(r.id===north.south.receipt.nativeRoadId)return [{...r,rows:r.rows.slice(0,north.south.receipt.nativeRow+1)}];
   if(r.id===north.north.receipt.nativeRoadId)return [{...r,rows:r.rows.slice(north.north.receipt.nativeRow)}];
   const pair=bank.pairs.find(p=>p.native.id===r.id);
   if(pair)return [{...r,rows:pair.retainedRows}];
   return superseded.has(r.id)||pendingIds.has(r.id)?[]:[r];
 });
 const high=ref.find(r=>r.id==='ramp-i5-sr54-4');
 const otherCore=ref.flatMap(r=>{
   if(r.id===coreId)return [];
   if(r.id===nb.core.id)return [{...r,rows:r.rows.slice(nb.coreCut)}];
   if(r.id===high.id)return [{...r,rows:r.rows.slice(0,sb.highBridgeEnd+1)}];
   return ['ramp-i5-sr54-1','e-street-to-sr54-east','ramp-i5-sr54-1-after-e-merge','sr54-east-receiver','sr54-west-approach'].includes(r.id)?[]:[r];
 });
 const pendingRoads=[...nativeRoads.filter(r=>pendingIds.has(r.id)),
   {...high,id:high.id+':unfitted-dry-tail',rows:high.rows.slice(sb.highBridgeEnd)}];
 const screen=packed=>{
   const rows=p=>packed?p.pavement.rows:p.rows,protectedHits=[],candidateHits=[],pendingHits=[],partHits=[],corridors=[],railHits=[];
   const nRows=p=>packed?p.pavement.retainedRows.map(i=>p.source.rows[i]):p.source.rows;
   for(let i=0;i<parts.length;i++){
     const p=parts[i],r=rows(p),check=(list,dest,getRows)=>{
       for(const q of list){const hit=portRibbonOverlap(r,getRows(q));if(hit.area>.00001)dest.push({part:p.id,road:q.id,...hit});}
     };
     check(protectedRoads,protectedHits,q=>q.rows);
     check(otherCore,candidateHits,q=>q.rows);
     check([...sb.parts,...nb.parts,...pre.parts,...entry.parts],candidateHits,rows);
     check([north.south,north.north],candidateHits,nRows);
     check(parts.slice(i+1),partHits,rows);
     check(pendingRoads,pendingHits,q=>q.rows);
     const rh=portRibbonClearance(r,packed?rail.packed.rows:rail.source.rows,{aOverB:6.8,bOverA:5.713});
     if(rh.area>.001)railHits.push({part:p.id,...rh});
     const waterArea=portRibbonOverlap(r,completeWaterway(water,packed),Infinity).area,
       trails=water.paths.map(q=>portRibbonOverlap(r,bikeRibbon(packed?q.packed:q.raw,plan.bike.width),4-1e-6));
     corridors.push({part:p.id,waterArea,trails,fillAllowed:p.fillAllowed});
   }
   return {protectedHits,candidateHits,pendingHits,partHits,corridors,railHits};
 };
 const outgoingLanes=Array.from({length:6},(_,i)=>({lane:i,branches:guides.filter(g=>g.from===forkNode(i)).map(g=>g.id)})),
   branchLanes=outgoingLanes.filter(v=>v.branches.some(id=>id.startsWith('swr-sb-e-direct-'))).map(v=>v.lane),
   throughLanes=outgoingLanes.filter(v=>v.branches.some(id=>id.startsWith('swr-sb-e-through-'))).map(v=>v.lane),
   exitOnly=branchLanes.length>0&&throughLanes.length<outgoingLanes.length&&branchLanes.every(i=>!throughLanes.includes(i));
 // Edge guides are shared by future paint, barrier, and mesh builders.
 // Never install a barrier across either shared fork or the signal socket.
 const exteriorEdges=parts.flatMap(p=>[-1,1].map(side=>({part:p.id,side,points:p.pavement.rows.map(r=>at(r,side<0?-r[6]:r[7]))})));
 return {activation:false,parts,approach,through,direct,core,sb,north,source,mid,signal,signalEnd,retainedSignalRows,
   forkIndex,bridgeStart,bridgeEnd,open1,full1,open2,full2,fork,approachRows,throughRows,directRows,
   guides,allGuides,seams,nodeSeams,exteriorEdges,raw:screen(false),fitted:screen(true),
   receipt:{fits:[f,g].map(fitReceipt),contacts,triangles:parts.reduce((n,p)=>n+validateTerrain(p.pavement.object.terrain),0),
     weaveLength:fork.station-full2},
   exitDecision:{from:'swr-sb-e-fork',branch:signalId,branchLanes,throughLanes,outgoingLanes,exitOnly,advanceRequiresRealLaneGraph:true},
   pending:['high flyover exit and return: coordinated grade, merge/branch geometry and shared two-lane signal receiver',
     'retained E Street NB tail and final merge','H and E Street signal junction turns in native replay',
     'all terrain support, rail/bridge/guardrail and authoritative collider integration',
     'actual runtime reference comparison and native all-movement replay'],missingMovements:sb.missingMovements};
}
