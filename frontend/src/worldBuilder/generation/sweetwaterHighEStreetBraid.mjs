// Held downstream E Street braid, as one composition of the direct exit
// and high flyover return. Preserve central plan, actual lane widths and
// native road identities; the candidate does not activate any world data.
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {buildSweetwaterRegionalWaterway} from './sweetwaterRegionalWaterway.mjs';
import {buildSweetwaterEasternAdapters,bikeRibbon,completeWaterway} from './sweetwaterEasternAdapters.mjs';
import {buildSweetwaterEastboundEntry} from './sweetwaterEastboundEntry.mjs';
import {buildSweetwaterRegionalRail} from './sweetwaterRegionalRail.mjs';
import {buildSweetwaterEStreetPremerge} from './sweetwaterEStreetPremerge.mjs';
import {buildSweetwaterSouthernNorthbound,withKnots} from './sweetwaterSouthernNorthbound.mjs';
import {buildSweetwaterSouthernSouthbound} from './sweetwaterSouthernSouthbound.mjs';
import {buildSweetwaterDirectEStreetExit} from './sweetwaterDirectEStreetExit.mjs';
import {buildSweetwaterHighReturn} from './sweetwaterHighReturn.mjs';
import {section,guide,pathReceipt,probeGuides,fitReceipt} from './sweetwaterEastboundExit.mjs';
import {ribbonPort,fitSweetwaterPort,portRibbonOverlap,portRibbonClearance} from './sweetwaterRegionalPorts.mjs';
import {validateTerrain} from '../document/terrainGrid.ts';

const w=3.65,h=w/2,highId='ramp-i5-sr54-4',signalId='ramp-e-street-signal';
const lane=i=>(i-.5)*w,at=(r,d=0)=>[r[0]+r[3]*d,r[1],r[2]+r[4]*d];
const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const seam=(a,d,b,e)=>gap(at(a,d),at(b,e));
const node=(id,i,l)=>id+':lane-'+l+'@'+i;
const ease=t=>(t=Math.max(0,Math.min(1,t)),t*t*t*(10+t*(-15+6*t)));
const window=(rows,a,b)=>rows.filter(r=>r[5]>=a-1e-8&&r[5]<=b+1e-8);
const shift=(r,d)=>[...r.slice(0,5),r[5]+d,...r.slice(6)];
const checked=(f,id)=>{if(!f.accepted)throw Error('Held high E Street fit invalid: '+id+' '+f.reason);return f;};
const oneLanePort=p=>{
 const d=1.5*w,f=1-p.curvature*d,n=[-p.tangent[1],p.tangent[0]];
 if(f<=0)throw Error('High E Street parallel port folds');
 return {...p,point:[p.point[0]+d*n[0],p.point[1],p.point[2]+d*n[1]],grade:p.grade/f,
   curvature:p.curvature/f,lanes:1,left:h,right:h+3};
};
function intermediate(plan){
 const {origin:[ox,oz],east:[ex,ez],south:[sx,sz]}=plan.localFrame,x=-68,y=19.7,z=175,tx=.2,tz=Math.sqrt(1-tx*tx);
 return {point:[ox+x*ex+z*sx,y,oz+x*ez+z*sz],tangent:[tx*ex+tz*sx,tx*ez+tz*sz],curvature:0,grade:-.015,lanes:1,left:h+3,right:h+3};
}
function siteZ(plan,r){const {origin:[ox,oz],south:[sx,sz]}=plan.localFrame;return (r[0]-ox)*sx+(r[2]-oz)*sz;}
const datum=(id,rows)=>({id,rows,lanes:{forward:2,backward:0}});

export function buildSweetwaterHighEStreetBraid(nativeRoads,plan=buildSweetwaterReferencePlan(),
 water=buildSweetwaterRegionalWaterway(plan),bank=buildSweetwaterEasternAdapters(nativeRoads,plan,water),
 entry=buildSweetwaterEastboundEntry(nativeRoads,plan,water,bank),rail=buildSweetwaterRegionalRail(nativeRoads,plan,water,bank,entry),
 pre=buildSweetwaterEStreetPremerge(nativeRoads,plan,water,bank,entry,rail),
 nb=buildSweetwaterSouthernNorthbound(nativeRoads,plan,water,bank,entry,rail,pre),
 sb=buildSweetwaterSouthernSouthbound(nativeRoads,plan,water,bank,entry,rail,pre,nb),
 direct=buildSweetwaterDirectEStreetExit(nativeRoads,plan,water,bank,entry,rail,pre,nb,sb),
 high=buildSweetwaterHighReturn(nativeRoads,plan,water,bank,entry,rail,pre,nb,sb,direct)){
 const ref=projectSweetwaterReferencePlan(plan),native=new Map(nativeRoads.map(r=>[r.id,r])),
   sourceHigh=high.high,signalRoad=native.get(signalId),signalCut=8,
   highStation=sourceHigh.rows[high.highCut][5],
   highRows=[...sourceHigh.rows.slice(0,high.highCut+1),...high.upper.rows.slice(1).map(r=>shift(r,highStation))],
   fi=highRows.findIndex(r=>r[5]>highStation&&siteZ(plan,r)>=107),
   fork=ribbonPort(datum('swr-high-braid-datum',highRows),fi),fs=fork.station,
   full=fs-25,openIndex=highRows.findLastIndex(r=>r[5]<=fs-90),openRow=highRows[openIndex],open=openRow[5],
   directEnd=direct.directRows.at(-1)[5],
   directRows=[...direct.directRows,...signalRoad.rows.slice(2,direct.signalEnd+1).map(r=>shift(r,directEnd))],
   di=directRows.findIndex(r=>r[5]>260&&siteZ(plan,r)>=245),
   merge=ribbonPort(datum('swr-e-braid-signal-datum',directRows),di),ms=merge.station,
   taperEnd=directEnd+signalRoad.rows[signalCut][5],
   source=oneLanePort(fork),target=oneLanePort(merge),mid=intermediate(plan),
   f=checked(fitSweetwaterPort(source,mid,{minRadius:50,maxGrade:.08}),'outer high feeder'),
   g=checked(fitSweetwaterPort(mid,target,{minRadius:50,maxGrade:.08}),'cross above return and join signal');
 if(!(high.west.localCut<openIndex&&openIndex<high.highCut&&high.highCut<fi&&full>highStation&&
      ms<directEnd&&taperEnd-ms>=32&&taperEnd-ms<=45))throw Error('Braid fork, merge or taper source reservation changed');
 // The two travel lane centers and the existing inner shoulder never
 // move. Add one full outside auxiliary only after the central crossing.
 // Keep the previous reference/return seam at its exact original row.
 const highApproachRows=withKnots(highRows.slice(openIndex,fi+1),[open,full]).map(r=>[
   ...r.slice(0,7),r[7]+w*ease((r[5]-open)/(full-open))]);
 highApproachRows.at(-1)[7]=2*w+3;
 const highThroughRows=highRows.slice(fi).map(r=>[...r.slice(0,7),w+3*ease((r[5]-fs-12)/45)]);
 highThroughRows[0][7]=w;highThroughRows.at(-1)[7]=high.upper.rows.at(-1)[7];
 // At both gore edges the adjacent shoulders have no duplicate pavement.
 // Their full outside shoulders stay constant; restore the internal
 // shoulders only as the two paths separate, and close them before merge.
 const outerRows=f.rows.map(r=>[...r.slice(0,6),h+3*ease((r[5]-12)/45),r[7]]),
   crossRows=g.rows.map(r=>[...r.slice(0,6),h+3*(1-ease((r[5]-(g.length-65))/45)),r[7]]),
   directUpperStart=direct.direct[1].rows[0][5],
   directApproachRows=window(directRows,directUpperStart,ms).map(r=>[
     ...r.slice(0,7),w+(r[7]-w)*(1-ease((r[5]-(ms-65))/45))]),
   receiverRows=window(directRows,ms,taperEnd).map(r=>[...r.slice(0,7),w+3+w*(1-ease((r[5]-ms)/(taperEnd-ms)))]);
 outerRows[0][6]=h;crossRows.at(-1)[6]=h;directApproachRows.at(-1)[7]=w;
 receiverRows[0][7]=2*w+3;receiverRows.at(-1)[7]=signalRoad.rows[signalCut][7];
 const make=(name,rows,kind,opts)=>({...section('swr-e-braid',name,rows,opts),structure:kind,fillAllowed:false}),
   prior={...make('retained-high-prefix',sourceHigh.rows.slice(high.west.localCut,openIndex+1),'retained-reference'),
     spans:sourceHigh.structure.filter(t=>t.to>sourceHigh.rows[high.west.localCut][5]&&t.from<openRow[5]).map(t=>({...t,from:Math.max(t.from,sourceHigh.rows[high.west.localCut][5]),to:Math.min(t.to,openRow[5])}))},
   highApproach=make('high-auxiliary',highApproachRows,'bridge-reservation',{preserveHead:12,preserveTail:12}),
   highThrough=make('high-return-tail',highThroughRows,'bridge-reservation',{preserveHead:12}),
   outer=make('high-exit-outer',outerRows,'bridge-reservation',{preserveHead:12}),
   crossing=make('high-exit-crossing',crossRows,'bridge-reservation',{preserveTail:12}),
   directApproach=make('direct-upper-approach',directApproachRows,'bridge-reservation',{preserveTail:12}),
   receiver=make('three-to-two-receiver',receiverRows,'bridge-reservation',{preserveHead:12}),
   retainedSignalRows=signalRoad.rows.slice(signalCut,direct.signalEnd+1),
   retainedSignal=section(signalId,'retained-after-braid',retainedSignalRows),
   parts=[highApproach,highThrough,outer,crossing,directApproach,receiver],
   retainedParts=[...high.parts.filter(p=>p!==high.upper),...direct.parts.filter(p=>p!==direct.direct[1])];
 const guides=[],owners=[],add=(id,from,to,rows,a,b,kind,owner)=>{guides.push(guide(id,from,to,rows,a,b,kind));owners.push(owner);};
 const beforeNode=i=>node(highId,openIndex,i),fullNode=i=>'swr-high-e-full:lane-'+i,
   fNode=i=>'swr-high-e-fork:lane-'+i,mNode=i=>'swr-e-braid-merge:lane-'+i;
 // The retained native west adapter feeds the actual earlier high rows.
 // Allow adjacent changes on the long upstream two-lane span before opening.
 for(let i=0;i<2;i++)for(let j=0;j<2;j++)
   add('swr-e-braid-prior-'+i+'-'+j,node(highId,high.west.localCut,i),beforeNode(j),prior.rows,lane(i),lane(j),i===j?'travel':'lane-change',prior);
 for(let i=0;i<2;i++){
   for(let j=0;j<2;j++){
     add('swr-e-braid-aux-open-'+i+'-'+j,beforeNode(i),fullNode(j),window(highApproachRows,open,full),lane(i),lane(j),i===j?'travel':'lane-change',highApproach);
     add('swr-e-braid-return-'+i+'-'+j,fNode(i),'swr-return-mid:lane-'+j,highThrough.rows,lane(i),lane(j),i===j?'travel':'lane-change',highThrough);
     add('swr-e-braid-direct-'+i+'-'+j,'swr-sb-e-mid:lane-'+i,mNode(j),directApproach.rows,lane(i),lane(j),i===j?'travel':'lane-change',directApproach);
     add('swr-e-braid-receiver-'+i+'-'+j,mNode(i),node(signalId,signalCut,j),receiver.rows,lane(i),lane(j),i===j?'travel':'lane-change',receiver);
     add('swr-e-braid-signal-'+i+'-'+j,node(signalId,signalCut,i),node(signalId,direct.signalEnd,j),retainedSignalRows,lane(i),lane(j),i===j?'travel':'lane-change',retainedSignal);
   }
 }
 add('swr-e-braid-third-opening',beforeNode(1),fullNode(2),window(highApproachRows,open,full),lane(1),lane(2),'taper',highApproach);
 for(let i=0;i<3;i++)add('swr-e-braid-fork-'+i,fullNode(i),fNode(i),window(highApproachRows,full,fs),lane(i),lane(i),'travel',highApproach);
 add('swr-e-braid-high-exit',fNode(2),'swr-high-e-mid:lane-0',outer.rows,0,0,'travel',outer);
 add('swr-e-braid-high-crossing','swr-high-e-mid:lane-0',mNode(2),crossing.rows,0,0,'travel',crossing);
 add('swr-e-braid-taper',mNode(2),node(signalId,signalCut,1),receiver.rows,lane(2),lane(1),'taper',receiver);
 const removed=g=>['swr-return-original-high-','swr-return-upper-','swr-sb-e-upper-','swr-sb-e-signal-'].some(p=>g.id.startsWith(p)),
   allGuides=[...high.allGuides.filter(g=>!removed(g)),...guides],
   contacts=guides.map((g,i)=>({id:g.id,...probeGuides([g],[owners[i].pavement.object]),...pathReceipt(g)}));
 const first=p=>p.rows[0],last=p=>p.rows.at(-1);
 const seams={priorLeft:seam(last(prior),-last(prior)[6],first(highApproach),-first(highApproach)[6]),
   priorRight:seam(last(prior),last(prior)[7],first(highApproach),first(highApproach)[7]),
   highForkLeft:seam(last(highApproach),-last(highApproach)[6],first(highThrough),-first(highThrough)[6]),
   highForkInner:seam(first(highThrough),w,first(outer),-h),
   highForkRight:seam(first(outer),h+3,last(highApproach),2*w+3),
   highReturnLeft:seam(last(highThrough),-last(highThrough)[6],first(high.returnRamp),-first(high.returnRamp)[6]),
   highReturnRight:seam(last(highThrough),last(highThrough)[7],first(high.returnRamp),first(high.returnRamp)[7]),
   highMid:gap(last(outer).slice(0,3),first(crossing).slice(0,3)),
   directLeft:seam(last(direct.direct[0]),-last(direct.direct[0])[6],first(directApproach),-first(directApproach)[6]),
   directRight:seam(last(direct.direct[0]),last(direct.direct[0])[7],first(directApproach),first(directApproach)[7]),
   mergeLeft:seam(last(directApproach),-last(directApproach)[6],first(receiver),-first(receiver)[6]),
   mergeInner:seam(last(directApproach),w,last(crossing),-h),
   mergeRight:seam(last(crossing),h+3,first(receiver),2*w+3),
   signalLeft:seam(last(receiver),-last(receiver)[6],first(retainedSignal),-first(retainedSignal)[6]),
   signalRight:seam(last(receiver),last(receiver)[7],first(retainedSignal),first(retainedSignal)[7])};
 const superseded=new Set([...bank.supersededRoads,entry.entry.id,entry.parent.exit.id,...pre.superseded,
   'i5-north-3','i5-north-4','i5-north-4-after-e-merge','i5-north-5-merge','i5-north-5-taper','i5-south-approach']);
 const legacyIds=new Set(['i5-south-2','i5-south-e-approach','i5-south-braid','i5-south-3','i5-south-taper',
   'ramp-sr54-i5-landing','ramp-sr54-e-street','ramp-i5-e-street']);
 const protectedRoads=nativeRoads.flatMap(r=>{
   if(r.id===signalId)return [{...r,rows:r.rows.slice(signalCut)}];
   if(r.id==='i5-south-4')return [{...r,rows:sb.oldMain}];
   if(r.id==='ramp-h-i5-off-s')return [{...r,rows:sb.oldH}];
   if(r.id==='i5-north-2')return [{...r,rows:nb.oldMain}];
   if(r.id==='ramp-h-i5-on-n')return [{...r,rows:nb.oldH}];
   if(r.id==='e-street-to-i5-north')return [{...r,rows:pre.retainedNBRows}];
   if(r.id===entry.entry.id)return [{...r,rows:entry.entry.retainedRows}];
   if(r.id===entry.parent.exit.id)return [{...r,rows:entry.parent.exit.retainedRows}];
   if(r.id===direct.north.south.receipt.nativeRoadId)return [{...r,rows:r.rows.slice(0,direct.north.south.receipt.nativeRow+1)}];
   if(r.id===direct.north.north.receipt.nativeRoadId)return [{...r,rows:r.rows.slice(direct.north.north.receipt.nativeRow)}];
   const pair=bank.pairs.find(p=>p.native.id===r.id);if(pair)return [{...r,rows:pair.retainedRows}];
   return superseded.has(r.id)||legacyIds.has(r.id)?[]:[r];
 });
 const otherCore=ref.flatMap(r=>{
   if(r.id===sb.core.id)return [];
   if(r.id===nb.core.id)return [{...r,rows:r.rows.slice(nb.coreCut)}];
   if(r.id===highId)return [{...r,rows:r.rows.slice(0,high.west.localCut+1)}];
   return ['ramp-i5-sr54-1','e-street-to-sr54-east','ramp-i5-sr54-1-after-e-merge','sr54-east-receiver','sr54-west-approach'].includes(r.id)?[]:[r];
 });
 const legacyRoads=nativeRoads.filter(r=>legacyIds.has(r.id));
 const screen=packed=>{
   const rows=p=>packed?p.pavement.rows:p.rows,protectedHits=[],candidateHits=[],legacyHits=[],partHits=[],corridors=[],railHits=[];
   const nRows=p=>packed?p.pavement.retainedRows.map(i=>p.source.rows[i]):p.source.rows;
   for(let i=0;i<parts.length;i++){
     const p=parts[i],r=rows(p),check=(list,dest,getRows)=>{
       for(const q of list){const hit=portRibbonOverlap(r,getRows(q));if(hit.area>.00001)dest.push({part:p.id,road:q.id,...hit});}
     };
     check(protectedRoads,protectedHits,q=>q.rows);
     check(otherCore,candidateHits,q=>q.rows);
     check([prior,...retainedParts,...nb.parts,...pre.parts,...entry.parts],candidateHits,rows);
     check(bank.tails,candidateHits,p=>packed?p.pavement.rows:p.fit.rows);
     check([direct.north.south,direct.north.north],candidateHits,nRows);
     check(parts.slice(i+1),partHits,rows);
     check(legacyRoads,legacyHits,q=>q.rows);
     const rh=portRibbonClearance(r,packed?rail.packed.rows:rail.source.rows,{aOverB:6.8,bOverA:5.713});
     if(rh.area>.001)railHits.push({part:p.id,...rh});
     corridors.push({part:p.id,waterArea:portRibbonOverlap(r,completeWaterway(water,packed),Infinity).area,
       trails:water.paths.map(q=>portRibbonOverlap(r,bikeRibbon(packed?q.packed:q.raw,plan.bike.width),4-1e-6)),fillAllowed:p.fillAllowed});
   }
   return {protectedHits,candidateHits,legacyHits,partHits,corridors,railHits};
 };
 const exteriorEdges=parts.flatMap(p=>[-1,1].map(side=>({part:p.id,side,points:p.pavement.rows.map(r=>at(r,side<0?-r[6]:r[7]))})));
 const outgoingLanes=Array.from({length:3},(_,i)=>({lane:i,branches:allGuides.filter(g=>g.from===fNode(i)).map(g=>g.id)})),
   branchLanes=outgoingLanes.filter(v=>v.branches.includes('swr-e-braid-high-exit')).map(v=>v.lane),
   throughLanes=outgoingLanes.filter(v=>v.branches.some(id=>id.startsWith('swr-e-braid-return-'))).map(v=>v.lane);
 return {activation:false,parts,retainedParts,prior,highApproach,highThrough,outer,crossing,directApproach,receiver,retainedSignal,
   high,direct,highRows,directRows,highApproachRows,highThroughRows,source,mid,target,fork,merge,fi,di,openIndex,open,full,signalCut,
   taperEnd,retainedSignalRows,guides,allGuides,seams,exteriorEdges,
   raw:screen(false),fitted:screen(true),
   receipt:{fits:[f,g].map(fitReceipt),contacts,openingLength:full-open,weaveLength:fs-full,taperLength:taperEnd-ms,
     triangles:parts.reduce((n,p)=>n+validateTerrain(p.pavement.object.terrain),0)},
   exitDecision:{from:'swr-high-e-fork',branch:signalId,branchLanes,throughLanes,outgoingLanes,
     exitOnly:branchLanes.length>0&&throughLanes.length<outgoingLanes.length&&branchLanes.every(i=>!throughLanes.includes(i)),advanceRequiresRealLaneGraph:true},
   pending:['Retained E Street NB tail and final merge, remaining I-805 movement',
     'H and E Street signal junction turns in native replay','Terrain support, rail/bridge/guardrail and authoritative collider integration',
     'Actual runtime reference comparison and native all-movement replay'],missingMovements:high.missingMovements};
}
