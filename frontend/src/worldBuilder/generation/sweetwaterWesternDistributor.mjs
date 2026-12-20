// Held inland distributor: keep the original I-805 exit upstream and
// route the southbound feeder around its west side. No runtime activation.
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {buildSweetwaterRegionalWaterway} from './sweetwaterRegionalWaterway.mjs';
import {buildSweetwaterEasternAdapters,completeWaterway,bikeRibbon} from './sweetwaterEasternAdapters.mjs';
import {buildSweetwaterEastboundEntry} from './sweetwaterEastboundEntry.mjs';
import {buildSweetwaterRegionalRail} from './sweetwaterRegionalRail.mjs';
import {buildSweetwaterEStreetPremerge} from './sweetwaterEStreetPremerge.mjs';
import {buildSweetwaterSouthernNorthbound} from './sweetwaterSouthernNorthbound.mjs';
import {buildSweetwaterEStreetNorthIntegration} from './sweetwaterEStreetNorthIntegration.mjs';
import {section,guide,fitReceipt,probeGuides,pathReceipt} from './sweetwaterEastboundExit.mjs';
import {ribbonPort,fitSweetwaterPort,portRibbonOverlap,portRibbonClearance} from './sweetwaterRegionalPorts.mjs';
import {validateTerrain} from '../document/terrainGrid.ts';

const w=3.65,h=w/2,entryId='ramp-i805-sr54-4',exitId='ramp-i805-sr54-8',highId='ramp-i5-sr54-4',innerId='ramp-i5-sr54-3';
const cut=27,mergeIndex=44,weaveIndex=77;
const ease=t=>(t=Math.max(0,Math.min(1,t)),t*t*t*(10+t*(-15+6*t)));
const at=(r,d)=>[r[0]+d*r[3],r[1],r[2]+d*r[4]],gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const lane=i=>(i-1.5)*w,local=i=>(i-.5)*w,node=(id,k,i)=>id+':lane-'+i+'@'+k;
const fit=(a,b,minRadius=45)=>{const f=fitSweetwaterPort(a,b,{minRadius,maxGrade:.08});if(!f.accepted)throw Error('Western distributor fit no longer valid: '+f.reason);return f;};
function offset(p,d,left,right,lanes){
 const n=[-p.tangent[1],p.tangent[0]],f=1-p.curvature*d;
 if(f<=0)throw Error('Western distributor offset folds');
 return {...p,point:[p.point[0]+d*n[0],p.point[1],p.point[2]+d*n[1]],curvature:p.curvature/f,grade:p.grade/f,left,right,lanes};
}
function forkPort(plan){
 const {origin:[ox,oz],east:[ex,ez],south:[sx,sz]}=plan.localFrame,t=170*Math.PI/180;
 return {point:[ox+215*ex-85*sx,15.7,oz+215*ez-85*sz],tangent:[Math.cos(t)*ex+Math.sin(t)*sx,Math.cos(t)*ez+Math.sin(t)*sz],
   curvature:-.003,grade:-.01,left:10.3,right:10.3,lanes:4};
}
const open=(id,rows,opts)=>({...section('swr-west-distributor',id,rows,opts),structure:'open-reservation',fillAllowed:false});
export function buildSweetwaterWesternDistributor(nativeRoads,plan=buildSweetwaterReferencePlan(),
 water=buildSweetwaterRegionalWaterway(plan),bank=buildSweetwaterEasternAdapters(nativeRoads,plan,water),
 entry=buildSweetwaterEastboundEntry(nativeRoads,plan,water,bank),rail=buildSweetwaterRegionalRail(nativeRoads,plan,water,bank,entry),
 pre=buildSweetwaterEStreetPremerge(nativeRoads,plan,water,bank,entry,rail),
 nb=buildSweetwaterSouthernNorthbound(nativeRoads,plan,water,bank,entry,rail,pre),
 parent=buildSweetwaterEStreetNorthIntegration(nativeRoads,plan,water,bank,entry,rail,pre,nb)){
 const road=id=>{const r=nativeRoads.find(r=>r.id===id);if(!r)throw Error('Missing native road '+id);return r;};
 const a=road('sr54-west-5'),b=road('sr54-west-6'),r=road(entryId),exit=road(exitId),northEntry=road('ramp-i805-sr54-2'),
   west=bank.pairs.find(p=>p.direction==='west'),ref=projectSweetwaterReferencePlan(plan),
   high=west.tails.find(t=>t.road.id===highId),inner=west.tails.find(t=>t.road.id===innerId);
 if(road('i805-south-2').to!==r.from||road('i805-south-3').from!==r.from||a.to!==exit.from||a.to!==b.from||
    !exit.to.startsWith('i805:forward:')||northEntry.to!==a.from)throw Error('Native western directed junction changed');
 const highLocal=ribbonPort(ref.find(r=>r.id===highId),high.localCut),innerLocal=ribbonPort(ref.find(r=>r.id===innerId),inner.localCut),
   fork=forkPort(plan),carrier=fit(ribbonPort(b,west.cut),fork,55),
   carrierRoad={id:'swr-west-distributor',lanes:{forward:4,backward:0},rows:carrier.rows},
   merge=ribbonPort(carrierRoad,mergeIndex),target=offset(merge,2.5*w,h,h+3,1),
   feeder=fit(ribbonPort(r,cut),target),
   H=fit(offset(fork,-w,6.65,2*w,2),highLocal),N=fit(offset(fork,2*w,w,6.65,2),innerLocal);
 // Lane centre datum and three-metre exterior shoulder survive. Only
 // the merging edge closes its shoulder, not a through travel lane.
 const before=carrier.rows.slice(0,mergeIndex+1).map(q=>[...q.slice(0,7),2*w+3*(1-ease(q[5]/merge.station))]),
   after=carrier.rows.slice(mergeIndex).map(q=>[...q.slice(0,7),q[7]+w]),
   feedRows=feeder.rows.map(q=>[...q.slice(0,6),h+(feeder.rows[0][6]-h)*(1-ease((q[5]-feeder.length+60)/45)),q[7]]),
   highRows=H.rows.map(q=>[...q.slice(0,7),2*w-w*ease(q[5]/H.length)+(highLocal.right-w)*ease((q[5]-H.length*.55)/(H.length*.45))]);
 const parts=[open('four-lane-approach',before,{preserveTail:12}),open('five-lane-carrier',after,{preserveHead:12,preserveTail:12}),
   open('entry',feedRows,{preserveTail:12}),open('high-three-to-two',highRows,{preserveHead:12}),open('inner-two',N.rows,{preserveHead:12})];
 const [approach,common,join,highPart,innerPart]=parts;
 const retained=[section(a.id,'retained-window',a.rows.slice(1,-1)),section(b.id,'retained-window',b.rows.slice(1,west.cut+1)),
   section(r.id,'retained-prefix',r.rows.slice(1,cut+1)),section(exit.id,'retained-loop',exit.rows.slice(1,-1)),
   section(northEntry.id,'retained-loop',northEntry.rows.slice(1,-1))];
 const guides=[],contacts=[],owners=new Map(),add=(id,from,to,rows,d,e,kind,part,minimum=0)=>{
   const g=guide(id,from,to,rows,d,e,kind),geometry=pathReceipt(g);
   if(geometry.minRadius!==null&&geometry.minRadius<minimum)return;
   guides.push(g);owners.set(g.id,part);contacts.push({id:g.id,kind,...geometry,...probeGuides([g],[part.pavement.object])});
 };
 const C=(k,i)=>node('swr-west-distributor',k,i),end=carrier.rows.length-1;
 const exitNode=i=>node(b.id,1,i),startNode=i=>node(b.id,west.cut,i);
 // Retain the original upstream native lane choices and the actual exit
 // lane's shared centre at west-5/west-6. No artificial opposing links.
 const pins=[1,4,7,a.rows.length-2];
 for(let k=0;k<pins.length-1;k++)for(let i=0;i<4;i++)for(const j of [i-1,i,i+1].filter(j=>j>=0&&j<4)){
   const x=pins[k],y=pins[k+1];add('swr-west-native-5-'+k+'-'+i+'-'+j,node(a.id,x,i),k===pins.length-2?exitNode(j):node(a.id,y,j),a.rows.slice(x,y+1),lane(i),lane(j),i===j?'travel':'lane-change',retained[0]);
 }
 add('swr-west-native-exit',exitNode(3),node(exitId,exit.rows.length-2,0),exit.rows.slice(1,-1),0,0,'retained-exit',retained[3]);
 add('swr-west-retained-north-entry',node(northEntry.id,1,0),node(a.id,1,3),northEntry.rows.slice(1,-1),0,0,'retained-entry',retained[4]);
 add('swr-west-retained-south-entry',node(entryId,1,0),node(entryId,cut,0),r.rows.slice(1,cut+1),0,0,'retained-entry',retained[2]);
 for(let i=0;i<4;i++)for(const j of [i-1,i,i+1].filter(j=>j>=0&&j<4)){
   add('swr-west-native-6-'+i+'-'+j,exitNode(i),startNode(j),b.rows.slice(1,west.cut+1),lane(i),lane(j),i===j?'travel':'lane-change',retained[1]);
   add('swr-west-before-'+i+'-'+j,startNode(i),C(mergeIndex,j),before,lane(i),lane(j),i===j?'travel':'lane-change',approach,i===j?0:39);
 }
 add(join.id,node(entryId,cut,0),C(mergeIndex,4),feedRows,0,0,'travel',join);
 for(const [x,y] of [[mergeIndex,weaveIndex],[weaveIndex,end]])for(let i=0;i<5;i++)for(const j of [i-1,i,i+1].filter(j=>j>=0&&j<5))
   add('swr-west-carrier-'+x+'-'+i+'-'+j,C(x,i),C(y,j),carrier.rows.slice(x,y+1).map(q=>[...q.slice(0,7),q[7]+w]),
     lane(i),lane(j),i===j?'travel':'lane-change',common,i===j?0:39);
 for(let i=0;i<2;i++){
   add('swr-west-high-'+i,C(end,i),node(highId,high.localCut,i),highRows,local(i),local(i),'travel',highPart);
   add('swr-west-inner-'+i,C(end,i+3),node(innerId,inner.localCut,i),N.rows,local(i),local(i),'travel',innerPart);
 }
 add('swr-west-high-drop',C(end,2),node(highId,high.localCut,1),highRows,1.5*w,h,'taper',highPart);
 const oldIds=new Set(west.tails.flatMap(t=>t.guides.map(g=>g.id))),
   allGuides=[...parent.allGuides.filter(g=>!oldIds.has(g.id)),...guides];
 const {braid,north}=parent,sb=braid.direct.sb,otherNorth=braid.direct.north.south;
 const superseded=new Set([...bank.supersededRoads,entry.entry.id,entry.parent.exit.id,...pre.superseded,
   'i5-north-3','i5-north-4','i5-north-4-after-e-merge','i5-north-5-merge','i5-north-5-taper','i5-south-approach',
   'i5-south-2','i5-south-e-approach','i5-south-braid','i5-south-3','i5-south-taper','ramp-sr54-i5-landing','ramp-sr54-e-street','ramp-i5-e-street','e-street-to-i5-north']);
 const protectedRoads=nativeRoads.flatMap(q=>{
   if(q.id===entryId)return [{...q,rows:q.rows.slice(0,cut+1)}];
   if(q.id===b.id)return [{...q,rows:q.rows.slice(0,west.cut+1)}];
   if(q.id==='ramp-e-street-signal')return [{...q,rows:q.rows.slice(braid.signalCut)}];
   if(q.id==='i5-south-4')return [{...q,rows:sb.oldMain}];
   if(q.id==='ramp-h-i5-off-s')return [{...q,rows:sb.oldH}];
   if(q.id==='i5-north-2')return [{...q,rows:nb.oldMain}];
   if(q.id==='ramp-h-i5-on-n')return [{...q,rows:nb.oldH}];
   if(q.id===entry.entry.id)return [{...q,rows:entry.entry.retainedRows}];
   if(q.id===entry.parent.exit.id)return [{...q,rows:entry.parent.exit.retainedRows}];
   if(q.id===otherNorth.receipt.nativeRoadId)return [{...q,rows:q.rows.slice(0,otherNorth.receipt.nativeRow+1)}];
   if(q.id===north.receipt.nativeRoadId)return [{...q,rows:q.rows.slice(parent.nativeCut)}];
   const pair=bank.pairs.find(p=>p.native.id===q.id);if(pair)return [{...q,rows:pair.retainedRows}];
   return superseded.has(q.id)?[]:[q];
 });
 const composed=[...parent.parts,...braid.parts,...braid.retainedParts,braid.prior,...nb.parts,...pre.parts,...entry.parts,...parent.lowerParts];
 const screen=packed=>{
   const rows=p=>packed?p.pavement.rows:p.rows,hits=(r,list,read)=>list.flatMap(q=>{const h=portRibbonOverlap(r,read(q));return h.area>1e-5?[{road:q.id,...h}]:[];});
   return parts.map((p,i)=>({part:p.id,native:hits(rows(p),protectedRoads,q=>q.rows),
     composed:hits(rows(p),composed,rows),mutual:hits(rows(p),parts.slice(i+1),rows),
     northAdapters:hits(rows(p),[north,otherNorth],q=>packed?q.pavement.retainedRows.map(i=>q.source.rows[i]):q.source.rows),
     rail:portRibbonClearance(rows(p),packed?rail.packed.rows:rail.source.rows,{aOverB:6.8,bOverA:5.713}),
     water:portRibbonOverlap(rows(p),completeWaterway(water,packed),Infinity).area,
     trails:water.paths.map(q=>portRibbonOverlap(rows(p),bikeRibbon(packed?q.packed:q.raw,plan.bike.width),4-1e-6))}));
 };
 const first=p=>p.pavement.rows[0],last=p=>p.pavement.rows.at(-1);
 const actualEdges={entryNativeLeft:gap(at(r.rows[cut],-r.rows[cut][6]),at(first(join),-first(join)[6])),
   entryNativeRight:gap(at(r.rows[cut],r.rows[cut][7]),at(first(join),first(join)[7])),
   nativeLeft:gap(at(b.rows[west.cut],-b.rows[west.cut][6]),at(first(approach),-first(approach)[6])),
   nativeRight:gap(at(b.rows[west.cut],b.rows[west.cut][7]),at(first(approach),first(approach)[7])),
   mergeInner:gap(at(last(approach),last(approach)[7]),at(last(join),-last(join)[6])),
   mergeOuter:gap(at(first(common),first(common)[7]),at(last(join),last(join)[7])),
   mergeLeft:gap(at(last(approach),-last(approach)[6]),at(first(common),-first(common)[6])),
   forkInner:gap(at(first(highPart),first(highPart)[7]),at(first(innerPart),-first(innerPart)[6])),
   forkLeft:gap(at(last(common),-last(common)[6]),at(first(highPart),-first(highPart)[6])),
   forkRight:gap(at(last(common),last(common)[7]),at(first(innerPart),first(innerPart)[7])),
   highLocalLeft:gap(at(last(highPart),-last(highPart)[6]),at(high.fit.rows.at(-1),-high.fit.rows.at(-1)[6])),
   highLocalRight:gap(at(last(highPart),last(highPart)[7]),at(high.fit.rows.at(-1),high.fit.rows.at(-1)[7])),
   innerLocalLeft:gap(at(last(innerPart),-last(innerPart)[6]),at(inner.fit.rows.at(-1),-inner.fit.rows.at(-1)[6])),
   innerLocalRight:gap(at(last(innerPart),last(innerPart)[7]),at(inner.fit.rows.at(-1),inner.fit.rows.at(-1)[7]))};
 const outgoing=new Map(),nodes=new Map(),nodeSeams=[];
 for(const g of allGuides){
   if(!outgoing.has(g.from))outgoing.set(g.from,[]);outgoing.get(g.from).push(g);
   for(const [id,p] of [[g.from,g.points[0].point],[g.to,g.points.at(-1).point]]){
     if(nodes.has(id))nodeSeams.push({id,gap:gap(nodes.get(id),p)});else nodes.set(id,p);
   }
 }
 const reach=start=>{const seen=new Set([start]),q=[start];while(q.length)for(const g of outgoing.get(q.shift())??[])if(!seen.has(g.to)){seen.add(g.to);q.push(g.to);}return seen;};
 const destinations=start=>{const seen=reach(start);return {north:[...seen].some(v=>v.startsWith(north.receipt.nativeRoadId+':')),south:[...seen].some(v=>v.startsWith('i5-south-4:')),
   exit:seen.has(node(exitId,exit.rows.length-2,0))};};
 const starts=[...Array.from({length:4},(_,i)=>node(a.id,1,i)),node(northEntry.id,1,0),node(entryId,1,0)],routes=starts.map(start=>({start,...destinations(start)}));
 const raw=screen(false),fitted=screen(true),conflicts=s=>s.flatMap(p=>[...p.native,...p.composed,...p.mutual,...p.northAdapters,p.rail,...p.trails]).reduce((n,q)=>n+q.conflictArea,0);
 const geometryClear=conflicts(raw)<1e-5&&conflicts(fitted)<1e-5&&[...raw,...fitted].every(p=>p.water===0&&p.rail.area===0&&p.trails.every(t=>t.area===0))&&Math.max(...Object.values(actualEdges))<1e-6;
 const contactClear=contacts.every(c=>c.missing===0&&c.maxHeightError<=.01&&c.maxGrade<=.08)&&nodeSeams.every(s=>s.gap<.001);
 const graphComplete=routes.every(q=>q.north&&q.south&&(q.start.startsWith(entryId)?!q.exit:q.exit));
 const forkChoices=Array.from({length:5},(_,i)=>({lane:i,...destinations(C(end,i))}));
 const exitLanes=Array.from({length:4},(_,i)=>({lane:i,...destinations(exitNode(i))})),
   exitOnly=exitLanes.some(q=>q.exit&&!q.north&&!q.south);
 // Shared merge and fork lines are explicitly excluded from the boundary
 // handoff. Complete structural and barrier placement is still pending.
 const exteriorEdges=[[approach,-1],[common,-1],[common,1],[join,1],[highPart,-1],[innerPart,1]].map(([p,side])=>({
   part:p.id,side,points:p.pavement.rows.map(q=>at(q,side<0?-q[6]:q[7]))}));
 const replaces={native:[{id:entryId,afterRow:cut},{id:b.id,afterRow:west.cut}],previousHeldTails:west.tails.map(t=>t.id),
   retainedCoreCuts:[{id:highId,row:high.localCut},{id:innerId,row:inner.localCut}]};
 return {activation:false,geometryClear,graphComplete,contactClear,parts,retained,protectedRoads,allGuides,guides,raw,fitted,actualEdges,routes,forkChoices,exteriorEdges,replaces,
   missingMovements:geometryClear&&graphComplete&&contactClear?parent.missingMovements.filter(m=>m.roadId!==entryId):parent.missingMovements,
   receipt:{fits:[carrier,feeder,H,N].map(fitReceipt),mergeStation:merge.station,weaveLengths:[carrier.rows[weaveIndex][5]-merge.station,carrier.length-carrier.rows[weaveIndex][5]],
     triangles:parts.reduce((n,p)=>n+validateTerrain(p.pavement.object.terrain),0),contacts,nodeSeams,
     rawConflict:conflicts(raw),packedConflict:conflicts(fitted)},
   signage:{fork:{lanes:forkChoices,exitOnly:false},retainedPublicExit:{roadId:exitId,direction:'S',lanes:exitLanes,exitOnly},
     pending:'Use the existing public exit guide planner; fit advance, arrows and gore confirmation only after native graph and placement clearance are verified.'},
   pending:['Source contact and transition clearance; all native replay, signed real lane graph, actual runtime map comparison, support/terrain/collider ownership and export budget']};
}
