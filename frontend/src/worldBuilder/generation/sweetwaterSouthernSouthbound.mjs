// Held southern SB through datum and H Street exit. Use the same four
// straight central lanes as the reference and reconcile them to the real
// regional southbound port, without crossing the previous NB recovery.
// The upstream two-branch E Street braid is a separate outstanding joint.
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {buildSweetwaterRegionalWaterway} from './sweetwaterRegionalWaterway.mjs';
import {buildSweetwaterEasternAdapters,bikeRibbon,completeWaterway} from './sweetwaterEasternAdapters.mjs';
import {buildSweetwaterEastboundEntry} from './sweetwaterEastboundEntry.mjs';
import {buildSweetwaterRegionalRail} from './sweetwaterRegionalRail.mjs';
import {buildSweetwaterEStreetPremerge} from './sweetwaterEStreetPremerge.mjs';
import {buildSweetwaterSouthernNorthbound,withKnots} from './sweetwaterSouthernNorthbound.mjs';
import {section,guide,pathReceipt,probeGuides,fitReceipt} from './sweetwaterEastboundExit.mjs';
import {ribbonPort,fitSweetwaterPort,portRibbonOverlap,portRibbonClearance} from './sweetwaterRegionalPorts.mjs';
import {validateTerrain} from '../document/terrainGrid.ts';

const w=3.65,h=w/2,half=2*w,mainId='i5-south-4',hId='ramp-h-i5-off-s',coreId='i5-south-core';
const coreCut=505,mainCut=16,hCut=18,retainedMainEnd=24;
const lane=i=>(i-1.5)*w;
const at=(r,d=0)=>[r[0]+r[3]*d,r[1],r[2]+r[4]*d];
const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const seam=(a,d,b,e)=>gap(at(a,d),at(b,e));
const ease=t=>(t=Math.max(0,Math.min(1,t)),t*t*t*(10+t*(-15+6*t)));
const node=(id,i,l)=>id+':lane-'+l+'@'+i;
const checked=(f,id)=>{if(!f.accepted)throw Error('Held SB southern fit invalid: '+id+' '+f.reason);return f;};
const range=(rows,a,b)=>rows.filter(r=>r[5]>=a-1e-8&&r[5]<=b+1e-8);

function exitPort(p){
 const d=lane(4),factor=1-p.curvature*d,n=[-p.tangent[1],p.tangent[0]];
 if(factor<=0)throw Error('Southern SB exit offset folds');
 return {...p,point:[p.point[0]+n[0]*d,p.point[1],p.point[2]+n[1]*d],
   curvature:p.curvature/factor,grade:p.grade/factor,lanes:1,left:h,right:h+3};
}

export function buildSweetwaterSouthernSouthbound(nativeRoads,plan=buildSweetwaterReferencePlan(),
 water=buildSweetwaterRegionalWaterway(plan),bank=buildSweetwaterEasternAdapters(nativeRoads,plan,water),
 entry=buildSweetwaterEastboundEntry(nativeRoads,plan,water,bank),rail=buildSweetwaterRegionalRail(nativeRoads,plan,water,bank,entry),
 pre=buildSweetwaterEStreetPremerge(nativeRoads,plan,water,bank,entry,rail),
 nb=buildSweetwaterSouthernNorthbound(nativeRoads,plan,water,bank,entry,rail,pre)){
 const native=new Map(nativeRoads.map(r=>[r.id,r])),projected=projectSweetwaterReferencePlan(plan),
   core=projected.find(r=>r.id===coreId),main=native.get(mainId),hRoad=native.get(hId);
 const start=ribbonPort(core,coreCut),target=ribbonPort(main,mainCut),hTarget=ribbonPort(hRoad,hCut),
   fit=checked(fitSweetwaterPort(start,target),'straight core to real southbound'),
   datum={id:'swr-sb-southern-datum',lanes:{forward:4,backward:0},rows:fit.rows},
   forkIndex=fit.rows.findIndex(r=>r[5]>=195),fork=ribbonPort(datum,forkIndex),
   hStart=exitPort(fork),hFit=checked(fitSweetwaterPort(hStart,hTarget,{minRadius:45,maxGrade:.08}),'H Street SB exit');
 // A future upper braid may reattach to this four-lane datum, but this
 // fork must not depend on a proposed sixth lane. Open only the real
 // H exit auxiliary and preserve the through lanes on the same datum.
 const knots=[0,45,90,135,fork.station],openStart=45,openEnd=135;
 if(fork.station-openEnd<45||fit.length-fork.station<45)throw Error('Insufficient SB exit weave/recovery interval');
 const approachRows=withKnots(fit.rows.slice(0,forkIndex+1),knots).map(r=>[
   ...r.slice(0,7),r[7]+w*ease((r[5]-openStart)/(openEnd-openStart))+(half+3-r[7])*ease((r[5]-(fork.station-40))/40)]);
 const throughRows=fit.rows.slice(forkIndex).map(r=>[
   ...r.slice(0,7),half+(r[7]-half)*ease((r[5]-fork.station)/(fit.length-fork.station))]);
 approachRows[0][7]=start.right;approachRows.at(-1)[7]=half+w+3;
 throughRows[0][7]=half;throughRows.at(-1)[7]=target.right;
 const approach=section('swr-sb-southern','five-lane-approach',approachRows),
   through=section('swr-sb-southern','four-lane-recovery',throughRows,{preserveHead:12}),
   hRamp=section('swr-h-street-sb','exit',hFit.rows,{preserveHead:12});
 const parts=[approach,through,hRamp],
   oldMain=main.rows.slice(mainCut),oldH=hRoad.rows.slice(hCut),hEnd=hRoad.rows.length-2,
   retainedMainWindow=main.rows.slice(mainCut,retainedMainEnd+1),retainedHWindow=hRoad.rows.slice(hCut,hEnd+1),
   retained=[section(mainId,'retained-window',retainedMainWindow),section(hId,'retained-window',retainedHWindow)];
 const guides=[],owners=[];
 const add=(id,from,to,rows,a,b,kind,owner)=>{guides.push(guide(id,from,to,rows,a,b,kind));owners.push(owner);};
 const forkNode=i=>'swr-sb-h-fork:lane-'+i,
   kNode=(k,i)=>k===0?node(coreId,coreCut,i):k===4?forkNode(i):'swr-sb-five:lane-'+i+'@'+k;
 for(let k=0;k<4;k++){
   const rows=range(approachRows,knots[k],knots[k+1]),count=k===3?5:4;
   for(let i=0;i<count;i++){
     add('swr-sb-five-'+k+'-'+i,kNode(k,i),kNode(k+1,i),rows,lane(i),lane(i),'travel',approach);
     for(const j of [i-1,i+1].filter(j=>j>=0&&j<count))
       add('swr-sb-five-change-'+k+'-'+i+'-'+j,kNode(k,i),kNode(k+1,j),rows,lane(i),lane(j),'lane-change',approach);
   }
 }
 add('swr-sb-fifth-opening',kNode(1,3),kNode(3,4),range(approachRows,openStart,openEnd),lane(3),lane(4),'taper',approach);
 for(let i=0;i<4;i++){
   add('swr-sb-recovery-'+i,forkNode(i),node(mainId,mainCut,i),through.rows,lane(i),lane(i),'travel',through);
   for(const j of [i-1,i+1].filter(j=>j>=0&&j<4))
     add('swr-sb-recovery-change-'+i+'-'+j,forkNode(i),node(mainId,mainCut,j),through.rows,lane(i),lane(j),'lane-change',through);
   add('swr-sb-native-'+i,node(mainId,mainCut,i),node(mainId,retainedMainEnd,i),retainedMainWindow,lane(i),lane(i),'travel',retained[0]);
   for(const j of [i-1,i+1].filter(j=>j>=0&&j<4))
     add('swr-sb-native-change-'+i+'-'+j,node(mainId,mainCut,i),node(mainId,retainedMainEnd,j),retainedMainWindow,lane(i),lane(j),'lane-change',retained[0]);
 }
 add(hRamp.id,forkNode(4),node(hId,hCut,0),hRamp.rows,0,0,'travel',hRamp);
 add('swr-h-sb-retained',node(hId,hCut,0),node(hId,hEnd,0),retainedHWindow,0,0,'travel',retained[1]);
 const allGuides=[...nb.allGuides,...guides],
   contacts=guides.map((g,i)=>({id:g.id,...probeGuides([g],[owners[i].pavement.object]),...pathReceipt(g)}));
 const seams={
   coreLeft:seam(core.rows[coreCut],-start.left,approach.rows[0],-approach.rows[0][6]),
   coreRight:seam(core.rows[coreCut],start.right,approach.rows[0],approach.rows[0][7]),
   forkLeft:seam(approach.rows.at(-1),-approach.rows.at(-1)[6],through.rows[0],-through.rows[0][6]),
   forkInner:seam(through.rows[0],half,hRamp.rows[0],-h),
   forkRight:seam(hRamp.rows[0],h+3,approach.rows.at(-1),approach.rows.at(-1)[7]),
   nativeMainLeft:seam(through.rows.at(-1),-target.left,main.rows[mainCut],-main.rows[mainCut][6]),
   nativeMainRight:seam(through.rows.at(-1),target.right,main.rows[mainCut],main.rows[mainCut][7]),
   nativeHLeft:seam(hRamp.rows.at(-1),-hTarget.left,hRoad.rows[hCut],-hRoad.rows[hCut][6]),
   nativeHRight:seam(hRamp.rows.at(-1),hTarget.right,hRoad.rows[hCut],hRoad.rows[hCut][7])
 };
 // Trace ownership explicitly: the replaced portions of native NB and
 // SB carriers are absent from the *candidate screen*, not from the game.
 // Keep the upper E Street signal/bridge and arterial road protected.
 const superseded=new Set([...bank.supersededRoads,entry.entry.id,entry.parent.exit.id,...pre.superseded,
   'i5-north-3','i5-north-4','i5-north-4-after-e-merge','i5-north-5-merge','i5-north-5-taper']);
 const pendingBraid=new Set(['i5-south-2','i5-south-e-approach','i5-south-braid','i5-south-3','i5-south-taper',
   'ramp-sr54-i5-landing','ramp-sr54-e-street','ramp-i5-e-street']);
 const protectedRoads=nativeRoads.flatMap(r=>{
   if(r.id===mainId)return [{...r,rows:oldMain}];
   if(r.id===hId)return [{...r,rows:oldH}];
   if(r.id==='i5-north-2')return [{...r,rows:nb.oldMain}];
   if(r.id==='ramp-h-i5-on-n')return [{...r,rows:nb.oldH}];
   if(r.id==='e-street-to-i5-north')return [{...r,rows:pre.retainedNBRows}];
   if(r.id===entry.entry.id)return [{...r,rows:entry.entry.retainedRows}];
   if(r.id===entry.parent.exit.id)return [{...r,rows:entry.parent.exit.retainedRows}];
   const pair=bank.pairs.find(p=>p.native.id===r.id);
   if(pair)return [{...r,rows:pair.retainedRows}];
   return superseded.has(r.id)||pendingBraid.has(r.id)?[]:[r];
 });
 const high=projected.find(r=>r.id==='ramp-i5-sr54-4'),
   highBridgeEnd=high.rows.findIndex(r=>r[5]>=high.structure.find(s=>s.kind==='bridge').to-1e-8);
 const otherCore=projected.flatMap(r=>{
   if(r.id===coreId)return [{...r,rows:r.rows.slice(0,coreCut+1)}];
   if(r.id===nb.core.id)return [{...r,rows:r.rows.slice(nb.coreCut)}];
   if(r.id===high.id)return [{...r,rows:r.rows.slice(0,highBridgeEnd+1)}];
   return ['ramp-i5-sr54-1','e-street-to-sr54-east','ramp-i5-sr54-1-after-e-merge','sr54-east-receiver','sr54-west-approach'].includes(r.id)?[]:[r];
 });
 const pendingRoads=[...nativeRoads.filter(r=>pendingBraid.has(r.id)),
   {...high,id:high.id+':unfitted-dry-tail',rows:high.rows.slice(highBridgeEnd)}];
 const screen=packed=>{
   const rows=p=>packed?p.pavement.rows:p.rows,protectedHits=[],candidateHits=[],pendingHits=[],partHits=[],dry=[],railHits=[];
   for(let i=0;i<parts.length;i++){
     const p=parts[i],r=rows(p),check=(list,dest,getRows)=>{
       for(const q of list){const hit=portRibbonOverlap(r,getRows(q));if(hit.area>.00001)dest.push({part:p.id,road:q.id,...hit});}
     };
     check(protectedRoads,protectedHits,q=>q.rows);
     check(otherCore,candidateHits,q=>q.rows);
     check([...nb.parts,...pre.parts,...entry.parts],candidateHits,rows);
     check(parts.slice(i+1),partHits,rows);
     check(pendingRoads,pendingHits,q=>q.rows);
     const rh=portRibbonClearance(r,packed?rail.packed.rows:rail.source.rows,{aOverB:6.8,bOverA:5.713});
     if(rh.area>.001)railHits.push({part:p.id,...rh});
     const crest=r.map(v=>[...v.slice(0,6),v[6]+.65,v[7]+.65]);
     dry.push({part:p.id,waterArea:portRibbonOverlap(r,completeWaterway(water,packed),Infinity).area,
       trailAreas:water.paths.map(q=>portRibbonOverlap(crest,bikeRibbon(packed?q.packed:q.raw,3.2),Infinity).area)});
   }
   return {protectedHits,candidateHits,pendingHits,partHits,dry,railHits};
 };
 // The installed H signal approach is retained verbatim, not redeclared
 // clear merely because the new connector ends before it. Its at-grade
 // overlaps with the local street approach belong to the native junction
 // transition gate rather than this new dry-ramp clearance screen.
 const retainedHJunction=['street-0','e-street-west'].map(id=>({road:id,...portRibbonOverlap(oldH,native.get(id).rows)}));
 const outgoingLanes=Array.from({length:5},(_,i)=>({lane:i,branches:allGuides.filter(g=>g.from===forkNode(i)).map(g=>g.id)})),
   branchLanes=outgoingLanes.filter(v=>v.branches.includes(hRamp.id)).map(v=>v.lane),
   throughLanes=outgoingLanes.filter(v=>v.branches.some(id=>id.startsWith('swr-sb-recovery-'))).map(v=>v.lane),
   exitOnly=branchLanes.length>0&&throughLanes.length<outgoingLanes.length&&branchLanes.every(i=>!throughLanes.includes(i));
 // These are edge *guides*, not guardrail colliders. The inner edges at
 // the fork must be jointly classified when physical gore ownership is built.
 const exteriorEdges=parts.flatMap(p=>[-1,1].map(side=>({part:p.id,side,points:p.pavement.rows.map(r=>at(r,side<0?-r[6]:r[7]))})));
 return {activation:false,parts,approach,through,hRamp,nb,core,coreCut,mainCut,hCut,retainedMainEnd,hEnd,retained,oldMain,oldH,
   start,target,hStart,hTarget,fork,forkIndex,knots,openStart,openEnd,exteriorEdges,seams,guides,allGuides,highBridgeEnd,
   raw:screen(false),fitted:screen(true),retainedHJunction,
   receipt:{fits:[fit,hFit].map(fitReceipt),contacts,weaveLength:fork.station-openEnd,
     triangles:parts.reduce((n,p)=>n+validateTerrain(p.pavement.object.terrain),0)},
   exitDecision:{from:'swr-sb-h-fork',branch:hRamp.id,branchLanes,throughLanes,outgoingLanes,exitOnly,advanceRequiresRealLaneGraph:true},
   pending:['E Street downstream exit braid: independent I-5 S exit and high flyover exit/return, real signal port',
     'retained E Street NB tail and final merge','H Street signal junction transition native replay',
     'all terrain, rail/bridge/guardrail and authoritative collider integration',
     'actual runtime reference comparison and native all-movement replay'],missingMovements:nb.missingMovements};
}
