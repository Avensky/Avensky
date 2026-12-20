// Held southern I-5 NB compound approach. Reuse the actual H Street ramp,
// the previously fitted sixth-lane feeder socket, and the straight datum
// at a dry cut before the river. This is not an installed road catalog.
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {buildSweetwaterRegionalWaterway} from './sweetwaterRegionalWaterway.mjs';
import {buildSweetwaterEasternAdapters,bikeRibbon,completeWaterway} from './sweetwaterEasternAdapters.mjs';
import {buildSweetwaterEastboundEntry} from './sweetwaterEastboundEntry.mjs';
import {section,guide,pathReceipt,probeGuides,fitReceipt} from './sweetwaterEastboundExit.mjs';
import {buildSweetwaterRegionalRail} from './sweetwaterRegionalRail.mjs';
import {buildSweetwaterEStreetPremerge} from './sweetwaterEStreetPremerge.mjs';
import {ribbonPort,fitSweetwaterPort,portRibbonOverlap,portRibbonClearance} from './sweetwaterRegionalPorts.mjs';
import {validateTerrain} from '../document/terrainGrid.ts';

const w=3.65,h=w/2,half=2*w,mainId='i5-north-2',hId='ramp-h-i5-on-n',coreId='i5-north-core';
const mainCut=49,retainedStart=37,hCut=8,mergeDistance=64,coreCut=380;
const at=(r,d=0)=>[r[0]+r[3]*d,r[1],r[2]+r[4]*d];
const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const ease=t=>(t=Math.max(0,Math.min(1,t)),t*t*t*(10+t*(-15+6*t)));
const lane=i=>(i-1.5)*w;
const node=(id,index,i)=>id+':lane-'+i+'@'+index;
const checked=(f,id)=>{
 if(!f.accepted)throw Error('Held NB southern fit invalid: '+id+' '+f.reason);
 return f;
};
function singlePort(p,d,left,right){
 const factor=1-p.curvature*d,n=[-p.tangent[1],p.tangent[0]];
 if(factor<=0)throw Error('Southern auxiliary offset folds');
 return {...p,point:[p.point[0]+n[0]*d,p.point[1],p.point[2]+n[1]*d],curvature:p.curvature/factor,
   grade:p.grade/factor,lanes:1,left,right};
}
// Keep exact native and fitted rows and insert steering knots only between
// them. All guides and the pavement are sampled from this one cross-section.
export function withKnots(rows,knots){
 const all=[...rows.map(r=>r[5]),...knots].sort((a,b)=>a-b).filter((s,i,a)=>!i||s-a[i-1]>1e-8);
 let i=0;
 return all.map(s=>{
   while(i<rows.length-2&&rows[i+1][5]<s-1e-8)i++;
   const a=rows[i],b=rows[i+1];
   if(Math.abs(s-a[5])<1e-8)return a.slice();
   if(Math.abs(s-b[5])<1e-8)return b.slice();
   const t=(s-a[5])/(b[5]-a[5]),r=a.map((v,k)=>v+(b[k]-v)*t),n=Math.hypot(r[3],r[4]);
   r[3]/=n;r[4]/=n;r[5]=s;return r;
 });
}
const range=(rows,a,b)=>rows.filter(r=>r[5]>=a-1e-8&&r[5]<=b+1e-8);
const seam=(a,d,b,e)=>gap(at(a,d),at(b,e));

export function buildSweetwaterSouthernNorthbound(nativeRoads,plan=buildSweetwaterReferencePlan(),
 water=buildSweetwaterRegionalWaterway(plan),bank=buildSweetwaterEasternAdapters(nativeRoads,plan,water),
 entry=buildSweetwaterEastboundEntry(nativeRoads,plan,water,bank),rail=buildSweetwaterRegionalRail(nativeRoads,plan,water,bank,entry),
 pre=buildSweetwaterEStreetPremerge(nativeRoads,plan,water,bank,entry,rail)){
 const native=new Map(nativeRoads.map(r=>[r.id,r])),projected=projectSweetwaterReferencePlan(plan),
   main=native.get(mainId),hRoad=native.get(hId),core=projected.find(r=>r.id===coreId);
 const start=ribbonPort(main,mainCut),fork=pre.mainPort,target=ribbonPort(core,coreCut);
 // The existing street overpass above the approach is retained. The cut
 // is downstream of its deck; previously tested upstream cuts failed
 // the 5.95 m full-ribbon gap. No cross-section or elevation is scaled.
 const before=checked(fitSweetwaterPort(start,fork),'native I-5 to feeder socket'),
   datum={id:'swr-nb-southern-datum',lanes:{forward:4,backward:0},rows:before.rows},
   mergeIndex=before.rows.findIndex(r=>r[5]>=before.length-mergeDistance),merge=ribbonPort(datum,mergeIndex),
   hJoin=singlePort(merge,lane(5),h,h+3),hStart=ribbonPort(hRoad,hCut),
   hFit=checked(fitSweetwaterPort(hStart,hJoin,{minRadius:45,maxGrade:.08}),'H north on-ramp'),
   after=checked(fitSweetwaterPort(fork,target),'feeder socket to straight core');
 const knots=[0,merge.station/3,merge.station*2/3,merge.station],opening=knots[2];
 const beforeRows=withKnots(before.rows.slice(0,mergeIndex+1),knots).map(r=>{
   const shoulder=(r[7]-half)*(1-ease((r[5]-(merge.station-45))/45));
   return [...r.slice(0,7),half+w*ease(r[5]/opening)+shoulder];
 });
 const carrierRows=before.rows.slice(mergeIndex).map(r=>[...r.slice(0,7),half+2*w+3]);
 // The fifth lane is still full width at the fork. Move its guide into the
 // fourth over a long eased interval, while a real recovery shoulder opens.
 const drop=after.length*.60,shoulder=after.length*.70;
 const afterRows=withKnots(after.rows,[drop,shoulder]).map(r=>[...r.slice(0,7),
   half+w*(1-ease(r[5]/drop))+(r[7]-half)*ease(r[5]/shoulder)]);
 // Pin exact boundaries (without relying on interpolation floating residues).
 beforeRows[0][7]=start.right;beforeRows.at(-1)[7]=half+w;
 carrierRows.at(-1)[7]=half+2*w+3;
 afterRows[0][7]=half+w;afterRows.at(-1)[7]=target.right;
 // Pin only the last 12 m of each converging ribbon. Coarse
 // chords otherwise enlarge a tiny source seam; do not
 // increase triangle cost along the whole dry approach.
 const goreTolerance={preserveTail:12};
 const approach=section('swr-nb-southern','five-lane-approach',beforeRows,goreTolerance),
   hRamp=section('swr-h-street-nb','entry',hFit.rows,goreTolerance),
   carrier=section('swr-nb-southern','six-lane-weave',carrierRows),
   out=section('swr-nb-southern','five-to-four-recovery',afterRows);
 const parts=[approach,hRamp,carrier,out];
 const oldMain=main.rows.slice(0,mainCut+1),oldH=hRoad.rows.slice(0,hCut+1);
 const retainedMainWindow=main.rows.slice(retainedStart,mainCut+1),retainedHWindow=hRoad.rows.slice(1,hCut+1);
 const retained=[section(mainId,'retained-window',retainedMainWindow),section(hId,'retained-window',retainedHWindow)];
 // This is the existing installed pavement's source window, not an extra
 // emitted surface or replacement. Its directed lane changes make the
 // leftmost native NB lane able to reach the new auxiliary.
 const guides=[],owners=[];
 const add=(id,from,to,rows,a,b,kind,owner)=>{
   guides.push(guide(id,from,to,rows,a,b,kind));owners.push(owner);
 };
 for(let i=0;i<4;i++){
   add('swr-nb-retained-'+i,node(mainId,retainedStart,i),node(mainId,mainCut,i),retainedMainWindow,lane(i),lane(i),'travel',retained[0]);
   for(const j of [i-1,i+1].filter(j=>j>=0&&j<4))
     add('swr-nb-retained-change-'+i+'-'+j,node(mainId,retainedStart,i),node(mainId,mainCut,j),retainedMainWindow,lane(i),lane(j),'lane-change',retained[0]);
 }
 add('swr-h-nb-retained',node(hId,1,0),node(hId,hCut,0),retainedHWindow,0,0,'travel',retained[1]);
 const mergeNode=i=>'swr-nb-h-merge:lane-'+i,
   forkNode=i=>i===5?pre.pendingNode:'swr-nb-six-fork:lane-'+i,
   kNode=(k,i)=>k===0?node(mainId,mainCut,i):k===3?mergeNode(i):'swr-nb-five:lane-'+i+'@'+k;
 for(let k=0;k<3;k++){
   const rows=range(beforeRows,knots[k],knots[k+1]),count=k===2?5:4;
   for(let i=0;i<count;i++){
     add('swr-nb-five-'+k+'-'+i,kNode(k,i),kNode(k+1,i),rows,lane(i),lane(i),'travel',approach);
     for(const j of [i-1,i+1].filter(j=>j>=0&&j<count))
       add('swr-nb-five-change-'+k+'-'+i+'-'+j,kNode(k,i),kNode(k+1,j),rows,lane(i),lane(j),'lane-change',approach);
   }
 }
 add('swr-nb-fifth-opening',kNode(0,3),kNode(2,4),range(beforeRows,0,opening),lane(3),lane(4),'taper',approach);
 add('swr-h-nb-entry',node(hId,hCut,0),mergeNode(5),hRamp.rows,0,0,'travel',hRamp);
 // The H lane is the outer sixth at the common seam; the fifth is opened
 // on the mainline before the joining branch. Both are full lanes for the
 // complete weaving window. Branch traffic can move left, while mainline
 // traffic can reach the outer exit, each across exactly one lane.
 for(let i=0;i<6;i++){
   add('swr-nb-six-'+i,mergeNode(i),forkNode(i),carrier.rows,lane(i),lane(i),'travel',carrier);
   for(const j of [i-1,i+1].filter(j=>j>=0&&j<6))
     add('swr-nb-six-change-'+i+'-'+j,mergeNode(i),forkNode(j),carrier.rows,lane(i),lane(j),'lane-change',carrier);
 }
 const afterNode=i=>'swr-nb-recovery:lane-'+i;
 for(let i=0;i<4;i++){
   add('swr-nb-recovery-before-'+i,forkNode(i),afterNode(i),range(afterRows,0,drop),lane(i),lane(i),'travel',out);
   add('swr-nb-recovery-after-'+i,afterNode(i),node(coreId,coreCut,i),range(afterRows,drop,after.length),lane(i),lane(i),'travel',out);
 }
 add('swr-nb-fifth-drop',forkNode(4),afterNode(3),range(afterRows,0,drop),lane(4),lane(3),'taper',out);
 const allGuides=[...pre.allGuides,...guides],
   contacts=guides.map((g,i)=>({id:g.id,...probeGuides([g],[owners[i].pavement.object]),...pathReceipt(g)}));
 const seams={
   nativeMainLeft:seam(main.rows[mainCut],-start.left,approach.rows[0],-approach.rows[0][6]),
   nativeMainRight:seam(main.rows[mainCut],start.right,approach.rows[0],approach.rows[0][7]),
   nativeHLeft:seam(hRoad.rows[hCut],-hStart.left,hRamp.rows[0],-hRamp.rows[0][6]),
   nativeHRight:seam(hRoad.rows[hCut],hStart.right,hRamp.rows[0],hRamp.rows[0][7]),
   mergeLeft:seam(approach.rows.at(-1),-approach.rows.at(-1)[6],carrier.rows[0],-carrier.rows[0][6]),
   mergeInner:seam(approach.rows.at(-1),half+w,hRamp.rows.at(-1),-h),
   mergeRight:seam(hRamp.rows.at(-1),h+3,carrier.rows[0],carrier.rows[0][7]),
   forkLeft:seam(carrier.rows.at(-1),-carrier.rows.at(-1)[6],out.rows[0],-out.rows[0][6]),
   forkInner:seam(out.rows[0],half+w,pre.i5.rows[0],-h),
   forkRight:seam(carrier.rows.at(-1),carrier.rows.at(-1)[7],pre.i5.rows[0],pre.i5.rows[0][7]),
   coreLeft:seam(out.rows.at(-1),-target.left,core.rows[coreCut],-core.rows[coreCut][6]),
   coreRight:seam(out.rows.at(-1),target.right,core.rows[coreCut],core.rows[coreCut][7])
 };
 // Explicit source replacement boundary. Legacy SB braid is NOT deleted:
 // screen its conflicts separately because that direction remains pending.
 const previous=new Set([...bank.supersededRoads,entry.entry.id,entry.parent.exit.id,...pre.superseded,
   'i5-north-3','i5-north-4','i5-north-4-after-e-merge','i5-north-5-merge','i5-north-5-taper']);
 const pendingSB=new Set(['i5-south-2','i5-south-e-approach','i5-south-braid','i5-south-3','i5-south-taper',
   'ramp-sr54-i5-landing','ramp-sr54-e-street','ramp-i5-e-street','ramp-e-street-signal']);
 const protectedRoads=nativeRoads.flatMap(r=>{
   if(r.id===mainId)return [{...r,rows:oldMain}];
   if(r.id===hId)return [{...r,rows:oldH}];
   if(r.id==='e-street-to-i5-north')return [{...r,rows:pre.retainedNBRows}];
   if(r.id===entry.entry.id)return [{...r,rows:entry.entry.retainedRows}];
   if(r.id===entry.parent.exit.id)return [{...r,rows:entry.parent.exit.retainedRows}];
   const pair=bank.pairs.find(p=>p.native.id===r.id);
   if(pair)return [{...r,rows:pair.retainedRows}];
   return previous.has(r.id)||pendingSB.has(r.id)?[]:[r];
 });
 const otherCore=projected.flatMap(r=>{
   if(r.id===coreId)return [{...r,rows:r.rows.slice(coreCut)}];
   return ['ramp-i5-sr54-1','e-street-to-sr54-east','ramp-i5-sr54-1-after-e-merge','sr54-east-receiver','sr54-west-approach'].includes(r.id)?[]:[r];
 });
 const screen=packed=>{
   const rows=p=>packed?p.pavement.rows:p.rows,protectedHits=[],candidateHits=[],pendingHits=[],partHits=[],dry=[],railHits=[];
   for(let i=0;i<parts.length;i++){
     const p=parts[i],r=rows(p),check=(list,dest,getRows)=>{
       for(const q of list){const hit=portRibbonOverlap(r,getRows(q));if(hit.area>.00001)dest.push({part:p.id,road:q.id,...hit});}
     };
     check(protectedRoads,protectedHits,q=>q.rows);
     check(otherCore,candidateHits,q=>q.rows);
     check([...pre.parts,...entry.parts],candidateHits,rows);
     check(parts.slice(i+1),partHits,rows);
     check(nativeRoads.filter(n=>pendingSB.has(n.id)),pendingHits,q=>q.rows);
     const rh=portRibbonClearance(r,packed?rail.packed.rows:rail.source.rows,{aOverB:6.8,bOverA:5.713});
     if(rh.area>.001)railHits.push({part:p.id,...rh});
     const crest=r.map(v=>[...v.slice(0,6),v[6]+.65,v[7]+.65]);
     dry.push({part:p.id,waterArea:portRibbonOverlap(r,completeWaterway(water,packed),Infinity).area,
       trailAreas:water.paths.map(q=>portRibbonOverlap(crest,bikeRibbon(packed?q.packed:q.raw,3.2),Infinity).area)});
   }
   return {protectedHits,candidateHits,pendingHits,partHits,dry,railHits};
 };
 const exteriorEdges=parts.flatMap(p=>[-1,1].map(side=>({part:p.id,side,points:p.pavement.rows.map(r=>at(r,side<0?-r[6]:r[7]))})));
 const outgoingLanes=Array.from({length:6},(_,i)=>({lane:i,
   branches:allGuides.filter(g=>g.from===forkNode(i)).map(g=>g.id)}));
 const branchLanes=outgoingLanes.filter(v=>v.branches.includes(pre.i5.id)).map(v=>v.lane),
   throughLanes=outgoingLanes.filter(v=>v.branches.some(id=>id.startsWith('swr-nb-recovery-')||id==='swr-nb-fifth-drop')).map(v=>v.lane);
 const exitOnly=branchLanes.length>0&&throughLanes.length<outgoingLanes.length&&
   branchLanes.every(i=>!throughLanes.includes(i));
 return {activation:false,parts,approach,hRamp,carrier,out,pre,core,coreCut,mainCut,retainedStart,hCut,retained,oldMain,oldH,
   start,fork,target,hStart,hJoin,merge,mergeIndex,knots,opening,drop,exteriorEdges,seams,guides,allGuides,
   raw:screen(false),fitted:screen(true),
   receipt:{fits:[before,hFit,after].map(fitReceipt),contacts,weaveLength:before.length-merge.station,
     triangles:parts.reduce((n,p)=>n+validateTerrain(p.pavement.object.terrain),0)},
   // A future installed exit guide must use this actual decision: the
   // sixth is the drop to SR-54 E, while fifth merges later into fourth.
   // Do not display these candidate signs in the current installed graph.
   exitDecision:{from:'swr-nb-six-fork',branch:pre.i5.id,branchLanes,throughLanes,outgoingLanes,
     exitOnly,advanceRequiresRealLaneGraph:true},
   pending:['coordinated opposite I-5 south dry approach and downstream E Street exit braid','E Street NB retained-tail final merge and signal turn',
     'H Street signal junction transition native replay','all terrain, rail/bridge/guardrail and authoritative collider integration',
     'actual runtime reference comparison and native all-movement replay'],missingMovements:pre.missingMovements};
}
