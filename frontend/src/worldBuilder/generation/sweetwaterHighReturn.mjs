// Held downstream high flyover return, joined to the four-lane SB datum.
// No installed object or route is changed. The high feeder's separate E
// exit and its common signal receiver remain an explicit unresolved fork.
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {buildSweetwaterRegionalWaterway} from './sweetwaterRegionalWaterway.mjs';
import {buildSweetwaterEasternAdapters,bikeRibbon,completeWaterway} from './sweetwaterEasternAdapters.mjs';
import {buildSweetwaterEastboundEntry} from './sweetwaterEastboundEntry.mjs';
import {buildSweetwaterRegionalRail} from './sweetwaterRegionalRail.mjs';
import {buildSweetwaterEStreetPremerge} from './sweetwaterEStreetPremerge.mjs';
import {buildSweetwaterSouthernNorthbound,withKnots} from './sweetwaterSouthernNorthbound.mjs';
import {buildSweetwaterSouthernSouthbound} from './sweetwaterSouthernSouthbound.mjs';
import {buildSweetwaterDirectEStreetExit} from './sweetwaterDirectEStreetExit.mjs';
import {section,guide,pathReceipt,probeGuides,fitReceipt} from './sweetwaterEastboundExit.mjs';
import {ribbonPort,fitSweetwaterPort,portRibbonOverlap,portRibbonClearance} from './sweetwaterRegionalPorts.mjs';
import {validateTerrain} from '../document/terrainGrid.ts';

const w=3.65,h=w/2,half=2*w,highId='ramp-i5-sr54-4',mainId='i5-south-4',hId='ramp-h-i5-off-s';
const highCut=563,mergeY=6.8,mergeGrade=-.045;
const lane=i=>(i-1.5)*w,localLane=i=>(i-.5)*w;
const at=(r,d=0)=>[r[0]+r[3]*d,r[1],r[2]+r[4]*d];
const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const seam=(a,d,b,e)=>gap(at(a,d),at(b,e));
const node=(id,i,l)=>id+':lane-'+l+'@'+i;
const ease=t=>(t=Math.max(0,Math.min(1,t)),t*t*t*(10+t*(-15+6*t)));
const checked=(f,id)=>{if(!f.accepted)throw Error('Held high return fit invalid: '+id+' '+f.reason);return f;};
const window=(rows,a,b)=>rows.filter(r=>r[5]>=a-1e-8&&r[5]<=b+1e-8);
function offset(p,d,lanes,left,right){
 const f=1-p.curvature*d,n=[-p.tangent[1],p.tangent[0]];
 if(f<=0)throw Error('High return parallel port folds');
 return {...p,point:[p.point[0]+n[0]*d,p.point[1],p.point[2]+n[1]*d],grade:p.grade/f,curvature:p.curvature/f,lanes,left,right};
}
function intermediate(plan){
 const {origin:[ox,oz],east:[ex,ez],south:[sx,sz]}=plan.localFrame,x=-50,y=12.4,z=195,tx=.3,tz=Math.sqrt(1-tx*tx);
 return {point:[ox+x*ex+z*sx,y,oz+x*ez+z*sz],tangent:[tx*ex+tz*sx,tx*ez+tz*sz],curvature:0,grade:-.065,lanes:2,left:w+3,right:w+3};
}
// Preserve the complete surveyed I-5 plan and the actual endpoint
// heights/tangents. Only the dry continuation's vertical datum changes.
function vertical(a,b,ga,gb,s,len){
 const t=s/len,v=ga*len,u=gb*len,p=b-a-v,q=u-v;
 return a+v*t+(10*p-4*q)*t**3+(-15*p+7*q)*t**4+(6*p-3*q)*t**5;
}
export function buildSweetwaterHighReturn(nativeRoads,plan=buildSweetwaterReferencePlan(),
 water=buildSweetwaterRegionalWaterway(plan),bank=buildSweetwaterEasternAdapters(nativeRoads,plan,water),
 entry=buildSweetwaterEastboundEntry(nativeRoads,plan,water,bank),rail=buildSweetwaterRegionalRail(nativeRoads,plan,water,bank,entry),
 pre=buildSweetwaterEStreetPremerge(nativeRoads,plan,water,bank,entry,rail),
 nb=buildSweetwaterSouthernNorthbound(nativeRoads,plan,water,bank,entry,rail,pre),
 sb=buildSweetwaterSouthernSouthbound(nativeRoads,plan,water,bank,entry,rail,pre,nb),
 direct=buildSweetwaterDirectEStreetExit(nativeRoads,plan,water,bank,entry,rail,pre,nb,sb)){
 const native=new Map(nativeRoads.map(r=>[r.id,r])),ref=projectSweetwaterReferencePlan(plan),
   high=ref.find(r=>r.id===highId),west=bank.tails.find(t=>t.road.id===highId),
   base=checked(fitSweetwaterPort(sb.start,sb.target),'dry main datum'),
   mi=base.rows.findIndex(r=>r[5]>=150),fi=base.rows.findIndex(r=>r[5]>=215),s=base.rows[mi][5],end=base.length,forkS=base.rows[fi][5],
   datum={id:'swr-sb-high-return-datum',lanes:{forward:4,backward:0},rows:base.rows.map(r=>[
     r[0],r[5]===end?sb.target.point[1]:r[5]<=s?vertical(sb.start.point[1],mergeY,sb.start.grade,mergeGrade,r[5],s):vertical(mergeY,sb.target.point[1],mergeGrade,sb.target.grade,r[5]-s,end-s),...r.slice(2)])},
   merge=ribbonPort(datum,mi),fork=ribbonPort(datum,fi),source=ribbonPort(high,highCut),mid=intermediate(plan),target=offset(merge,3*w,2,w,w+3),
   f=checked(fitSweetwaterPort(source,mid,{minRadius:85,maxGrade:.08}),'high open span tail'),
   g=checked(fitSweetwaterPort(mid,target,{minRadius:85,maxGrade:.08}),'return to real southbound'),
   hStart=offset(fork,3.5*w,1,h,h+3),hf=checked(fitSweetwaterPort(hStart,sb.hTarget,{minRadius:45,maxGrade:.08}),'sixth lane H fork');
 if(!(west.localCut<highCut&&highCut<sb.highBridgeEnd&&forkS-s>=65&&end-forkS>=65))throw Error('High return source boundaries changed');
 const preRows=datum.rows.slice(0,mi+1).map(r=>[...r.slice(0,7),half+(r[7]-half)*(1-ease((r[5]-(s-60))/45))]);
 const carrierRows=datum.rows.slice(mi,fi+1).map(r=>[...r.slice(0,7),4*w+3]);
 const recoveryRows=datum.rows.slice(fi).map(r=>[...r.slice(0,7),3*w+(r[7]-3*w)*ease((r[5]-forkS)/(end-forkS))]);
 // One merge cross section, full 3.65m lanes; shoulders disappear only
 // at the two shared edges and reopen after their divergence.
 preRows[0][7]=sb.start.right;preRows.at(-1)[7]=half;
 recoveryRows[0][7]=3*w;recoveryRows.at(-1)[7]=sb.target.right;
 const make=(id,rows,structure,opts)=>({...section('swr-high-return',id,rows,opts),structure,fillAllowed:false}),
   approach=make('sb-approach',preRows,'dry-reservation',{preserveTail:12}),
   carrier=make('six-lane-carrier',carrierRows,'dry-reservation'),
   recovery=make('five-to-four-recovery',recoveryRows,'dry-reservation',{preserveHead:12}),
   hRamp=make('h-exit',hf.rows,'dry-reservation',{preserveHead:12}),
   upper=make('upper-open-span',f.rows,'bridge-reservation',{preserveHead:12}),
   returnRamp=make('two-lane-return',g.rows,'bridge-reservation',{preserveTail:12}),
   parts=[approach,carrier,recovery,hRamp,upper,returnRamp],
   prefix={...make('retained-high-prefix',high.rows.slice(west.localCut,highCut+1),'retained-reference'),
     // Preserve the earlier actual structure boundaries. The packing
     // here is solely for retained guide contact, not a second owner.
     spans:high.structure.filter(t=>t.to>high.rows[west.localCut][5]&&t.from<source.station).map(t=>({...t,from:Math.max(t.from,high.rows[west.localCut][5]),to:Math.min(t.to,source.station)}))},
   guides=[],owners=[];
 const add=(id,from,to,rows,a,b,kind,owner)=>{guides.push(guide(id,from,to,rows,a,b,kind));owners.push(owner);};
 const mNode=i=>'swr-sb-return-merge:lane-'+i,fNode=i=>'swr-sb-new-h-fork:lane-'+i;
 const via=(k,i)=>'swr-sb-return-approach:lane-'+i+'@'+k;
 const ks=[0,37.5,75,112.5,s],ar=withKnots(preRows,ks);
 for(let k=0;k<4;k++)for(let i=0;i<4;i++){
   for(const j of [i,i-1,i+1].filter(j=>j>=0&&j<4))
     add('swr-return-approach-'+k+'-'+i+'-'+j,k===0?node(sb.core.id,sb.coreCut,i):via(k,i),k===3?mNode(j):via(k+1,j),window(ar,ks[k],ks[k+1]),lane(i),lane(j),i===j?'travel':'lane-change',approach);
 }
 const ck=[s,(s+forkS)/2,forkS],cr=withKnots(carrierRows,ck);
 for(let k=0;k<2;k++)for(let i=0;i<6;i++)for(const j of [i,i-1,i+1].filter(j=>j>=0&&j<6))
   add('swr-return-carrier-'+k+'-'+i+'-'+j,k===0?mNode(i):'swr-return-carrier:lane-'+i,k===1?fNode(j):'swr-return-carrier:lane-'+j,
     window(cr,ck[k],ck[k+1]),lane(i),lane(j),i===j?'travel':'lane-change',carrier);
 for(let i=0;i<4;i++)for(const j of [i,i-1,i+1].filter(j=>j>=0&&j<4))
   add('swr-return-recovery-'+i+'-'+j,fNode(i),node(mainId,sb.mainCut,j),recovery.rows,lane(i),lane(j),i===j?'travel':'lane-change',recovery);
 add('swr-return-recovery-taper',fNode(4),node(mainId,sb.mainCut,3),recovery.rows,lane(4),lane(3),'taper',recovery);
 add(hRamp.id,fNode(5),node(hId,sb.hCut,0),hRamp.rows,0,0,'travel',hRamp);
 for(let i=0;i<2;i++){
   add('swr-return-original-high-'+i,node(highId,west.localCut,i),node(highId,highCut,i),prefix.rows,localLane(i),localLane(i),'travel',prefix);
   for(let j=0;j<2;j++){
     add('swr-return-upper-'+i+'-'+j,node(highId,highCut,i),'swr-return-mid:lane-'+j,upper.rows,localLane(i),localLane(j),i===j?'travel':'lane-change',upper);
     add('swr-return-land-'+i+'-'+j,'swr-return-mid:lane-'+i,mNode(4+j),returnRamp.rows,localLane(i),localLane(j),i===j?'travel':'lane-change',returnRamp);
   }
 }
 const retainedGuides=sb.guides.filter(g=>g.id.startsWith('swr-sb-native-')||g.id==='swr-h-sb-retained'),
   removed=new Set(sb.guides.map(g=>g.id)),
   allGuides=[...direct.allGuides.filter(g=>!removed.has(g.id)),...retainedGuides,...west.guides,...guides],
   contacts=guides.map((g,i)=>({id:g.id,...probeGuides([g],[owners[i].pavement.object]),...pathReceipt(g)}));
 const last=p=>p.rows.at(-1),first=p=>p.rows[0];
 const seams={mainStartLeft:seam(direct.throughRows.at(-1),-sb.start.left,first(approach),-sb.start.left),
   mainStartRight:seam(direct.throughRows.at(-1),sb.start.right,first(approach),sb.start.right),
   mergeLeft:seam(last(approach),-last(approach)[6],first(carrier),-first(carrier)[6]),
   mergeInner:seam(last(approach),half,last(returnRamp),-w),
   mergeRight:seam(last(returnRamp),w+3,first(carrier),4*w+3),
   forkLeft:seam(last(carrier),-last(carrier)[6],first(recovery),-first(recovery)[6]),
   forkInner:seam(first(recovery),3*w,first(hRamp),-h),
   forkRight:seam(first(hRamp),h+3,last(carrier),4*w+3),
   mainLeft:seam(last(recovery),-sb.target.left,sb.oldMain[0],-sb.target.left),
   mainRight:seam(last(recovery),sb.target.right,sb.oldMain[0],sb.target.right),
   hLeft:seam(last(hRamp),-sb.hTarget.left,sb.oldH[0],-sb.hTarget.left),
   hRight:seam(last(hRamp),sb.hTarget.right,sb.oldH[0],sb.hTarget.right),
   high:gap(last(prefix).slice(0,3),first(upper).slice(0,3)),
   mid:gap(last(upper).slice(0,3),first(returnRamp).slice(0,3))};
 const superseded=new Set([...bank.supersededRoads,entry.entry.id,entry.parent.exit.id,...pre.superseded,
   'i5-north-3','i5-north-4','i5-north-4-after-e-merge','i5-north-5-merge','i5-north-5-taper','i5-south-approach']);
 const pendingIds=new Set(['i5-south-2','i5-south-e-approach','i5-south-braid','i5-south-3','i5-south-taper',
   'ramp-sr54-i5-landing','ramp-sr54-e-street','ramp-i5-e-street']);
 const protectedRoads=nativeRoads.flatMap(r=>{
   if(r.id==='ramp-e-street-signal')return [{...r,rows:r.rows.slice(1)}];
   if(r.id===mainId)return [{...r,rows:sb.oldMain}];
   if(r.id===hId)return [{...r,rows:sb.oldH}];
   if(r.id==='i5-north-2')return [{...r,rows:nb.oldMain}];
   if(r.id==='ramp-h-i5-on-n')return [{...r,rows:nb.oldH}];
   if(r.id==='e-street-to-i5-north')return [{...r,rows:pre.retainedNBRows}];
   if(r.id===entry.entry.id)return [{...r,rows:entry.entry.retainedRows}];
   if(r.id===entry.parent.exit.id)return [{...r,rows:entry.parent.exit.retainedRows}];
   if(r.id===direct.north.south.receipt.nativeRoadId)return [{...r,rows:r.rows.slice(0,direct.north.south.receipt.nativeRow+1)}];
   if(r.id===direct.north.north.receipt.nativeRoadId)return [{...r,rows:r.rows.slice(direct.north.north.receipt.nativeRow)}];
   const pair=bank.pairs.find(p=>p.native.id===r.id);
   if(pair)return [{...r,rows:pair.retainedRows}];
   return superseded.has(r.id)||pendingIds.has(r.id)?[]:[r];
 });
 const otherCore=ref.flatMap(r=>{
   if(r.id===sb.core.id)return [];
   if(r.id===nb.core.id)return [{...r,rows:r.rows.slice(nb.coreCut)}];
   if(r.id===highId)return [{...r,rows:r.rows.slice(0,highCut+1)}];
   return ['ramp-i5-sr54-1','e-street-to-sr54-east','ramp-i5-sr54-1-after-e-merge','sr54-east-receiver','sr54-west-approach'].includes(r.id)?[]:[r];
 });
 const pendingRoads=nativeRoads.filter(r=>pendingIds.has(r.id));
 const screen=packed=>{
   const rows=p=>packed?p.pavement.rows:p.rows,protectedHits=[],candidateHits=[],pendingHits=[],partHits=[],corridors=[],railHits=[];
   const northRows=p=>packed?p.pavement.retainedRows.map(i=>p.source.rows[i]):p.source.rows;
   for(let i=0;i<parts.length;i++){
     const p=parts[i],r=rows(p),check=(list,dest,getRows)=>{
       for(const q of list){const hit=portRibbonOverlap(r,getRows(q));if(hit.area>.00001)dest.push({part:p.id,road:q.id,...hit});}
     };
     check(protectedRoads,protectedHits,q=>q.rows);
     check(otherCore,candidateHits,q=>q.rows);
     check([...direct.parts,...nb.parts,...pre.parts,...entry.parts],candidateHits,rows);
     check(bank.tails,candidateHits,p=>packed?p.pavement.rows:p.fit.rows);
     check([direct.north.south,direct.north.north],candidateHits,northRows);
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
 // Future paint and physical barrier builders use these exact packed
 // edges. The converging/diverging shared edges are not automatically
 // barriers; gore ownership remains an integration gate.
 const exteriorEdges=parts.flatMap(p=>[-1,1].map(side=>({part:p.id,side,points:p.pavement.rows.map(r=>at(r,side<0?-r[6]:r[7]))})));
 const outgoingLanes=Array.from({length:6},(_,i)=>({lane:i,branches:guides.filter(g=>g.from===fNode(i)).map(g=>g.id)})),
   branchLanes=outgoingLanes.filter(v=>v.branches.includes(hRamp.id)).map(v=>v.lane),
   throughLanes=outgoingLanes.filter(v=>v.branches.some(id=>id.startsWith('swr-return-recovery-'))).map(v=>v.lane);
 return {activation:false,parts,approach,carrier,recovery,hRamp,upper,returnRamp,prefix,high,west,direct,datum,
   highCut,mi,fi,source,mid,target,merge,fork,hStart,preRows,carrierRows,recoveryRows,guides,allGuides,seams,exteriorEdges,
   raw:screen(false),fitted:screen(true),
   receipt:{fits:[f,g,hf].map(fitReceipt),contacts,weaveLength:forkS-s,recoveryLength:end-forkS,
     triangles:parts.reduce((n,p)=>n+validateTerrain(p.pavement.object.terrain),0)},
   exitDecision:{from:'swr-sb-new-h-fork',branch:hRamp.id,branchLanes,throughLanes,outgoingLanes,
     exitOnly:branchLanes.length>0&&throughLanes.length<outgoingLanes.length&&branchLanes.every(i=>!throughLanes.includes(i)),advanceRequiresRealLaneGraph:true},
   pending:['High flyover E Street exit and its shared real signal receiver; do not activate return independently',
     'Retained E Street NB tail and final merge','H and E Street signal junction turns in native replay',
     'Terrain support, rail/bridge/guardrail and authoritative collider integration',
     'Actual runtime reference comparison and native all-movement replay'],missingMovements:direct.missingMovements};
}
