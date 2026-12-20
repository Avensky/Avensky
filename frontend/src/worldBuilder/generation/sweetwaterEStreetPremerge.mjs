// Held southern E Street premerge, tied to the real regional signal.
// The new I-5 feeder begins at a *prospective* sixth lane socket; its
// H Street auxiliary weave and the southern mainline install remain held.
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {buildSweetwaterRegionalWaterway} from './sweetwaterRegionalWaterway.mjs';
import {buildSweetwaterEasternAdapters,retainedGuides,bikeRibbon} from './sweetwaterEasternAdapters.mjs';
import {buildSweetwaterEastboundEntry} from './sweetwaterEastboundEntry.mjs';
import {section,guide,pathReceipt,probeGuides,fitReceipt} from './sweetwaterEastboundExit.mjs';
import {buildSweetwaterRegionalRail} from './sweetwaterRegionalRail.mjs';
import {ribbonPort,fitSweetwaterPort,easePortVertical,portRibbonOverlap,portRibbonClearance} from './sweetwaterRegionalPorts.mjs';
import {validateTerrain} from '../document/terrainGrid.ts';
const w=3.65,h=w/2,coreId='ramp-i5-sr54-1-after-e-merge',cut=165,nativeCut=10,nbCut=40;
const node=(id,index,lane)=>id+':lane-'+lane+'@'+index;
const point=(r,d=0)=>[r[0]+d*r[3],r[1],r[2]+d*r[4]];
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const ease=t=>(t=Math.max(0,Math.min(1,t)),t*t*t*(10+t*(-15+6*t)));
const fit=(a,b)=>{
 const f=fitSweetwaterPort(a,b,{minRadius:45,maxGrade:.08});
 if(!f.accepted)throw Error('E Street premerge fit failed: '+f.reason);
 return f;
};
function offsetPort(p,d,left,right){
 const factor=1-p.curvature*d,n=[-p.tangent[1],p.tangent[0]];
 if(factor<=0)throw Error('E Street port offset folds');
 return {...p,point:[p.point[0]+n[0]*d,p.point[1],p.point[2]+n[1]*d],curvature:p.curvature/factor,
   grade:p.grade/factor,lanes:1,left,right};
}
function forkPort(plan){
 const {origin:[ox,oz],east:[ex,ez],south:[sx,sz]}=plan.localFrame,
   x=100,z=275,tx=-.15,tz=-Math.sqrt(1-tx*tx);
 return {point:[ox+x*ex+z*sx,16,oz+x*ez+z*sz],tangent:[tx*ex+tz*sx,tx*ez+tz*sz],
   curvature:0,grade:-.035,lanes:1,left:h+3,right:h+3};
}
function bridgeSections(upper,lowers){
 const hits=[];
 for(let i=1;i<upper.length;i++)if(lowers.some(lower=>portRibbonOverlap(upper.slice(i-1,i+1),lower,Infinity).area>1e-6))hits.push(i);
 if(!hits.length)throw Error('Lost E Street upper crossing');
 const start=upper[hits[0]-1][5]-8,end=upper[hits.at(-1)][5]+8,
   a=upper.findLastIndex(r=>r[5]<=start),endIndex=upper.findIndex(r=>r[5]>=end),
   b=endIndex<0?upper.length-1:endIndex,continuation=b===upper.length-1;
 if(a<1)throw Error('E Street bridge needs a dry entry terminal');
 const wall=(r,sign)=>{
   const p=r.slice(),q=r.slice();
   p[6]=q[6]=r[6]+.25;p[7]=q[7]=r[7]+.25;
   q[0]+=sign*1.4*r[4];q[2]-=sign*1.4*r[3];
   return lowers.reduce((n,lower)=>n+portRibbonOverlap([p,q],lower,Infinity).area,0);
 };
 return {indices:[a,b],continuation,wallAreas:[wall(upper[a],-1),...(continuation?[]:[wall(upper[b],1)])],
   from:upper[a][5],to:upper[b][5],rows:upper.slice(a,b+1),fillAllowed:false};
}
const seamGap=(a,d,b,e)=>distance(point(a,d),point(b,e));

export function buildSweetwaterEStreetPremerge(nativeRoads,plan=buildSweetwaterReferencePlan(),water=buildSweetwaterRegionalWaterway(plan),
 bank=buildSweetwaterEasternAdapters(nativeRoads,plan,water),entry=buildSweetwaterEastboundEntry(nativeRoads,plan,water,bank),
 rail=buildSweetwaterRegionalRail(nativeRoads,plan,water,bank,entry)){
 const native=new Map(nativeRoads.map(r=>[r.id,r])),projected=projectSweetwaterReferencePlan(plan),
   core=projected.find(r=>r.id===coreId),approach=native.get('e-street-north-approach'),oldNB=native.get('e-street-to-i5-north'),
   main=native.get('i5-north-3'),mainPort=ribbonPort(main,nativeCut),local=ribbonPort(core,cut),fork=forkPort(plan);
 const signal=ribbonPort(approach,1),nbPort=ribbonPort(oldNB,nbCut);
 // A new lane adjacent to a prospective H Street auxiliary. No
 // fabricated native lane ID/path: the compound approach still needs
 // two real auxiliaries and its weaving connections before activation.
 const exitPort=offsetPort(mainPort,3.5*w,h,h+3),
   westFork=offsetPort(fork,0,h+3,h),eastFork=offsetPort(fork,w,h,h+3),
   leftMerge=offsetPort(local,-h,local.left-h,h),rightMerge=offsetPort(local,h,h,local.right-h);
 const commonFit=fit(signal,fork),nbFit=fit(westFork,nbPort),streetFit=fit(eastFork,rightMerge),
   i5OriginalFit=fit(exitPort,leftMerge),
   // The former packed inner edge exceeded the provisional 0.3 pp/m
   // vertical-rate screen, although the centre passed. Relief is held,
   // vertical-only and retains the same two ports and short rail bridge.
   // 0.4 keeps the previous packing cost in the tested composition.
   i5Fit=easePortVertical(i5OriginalFit,exitPort,leftMerge,.4);
 if(i5Fit.maxGrade>.08)throw Error('I-5 east feeder grade relief exceeds source limit');
 const commonRows=commonFit.rows.map(r=>[...r.slice(0,7),r[7]+w*ease(r[5]/commonFit.length)]);
 const open=bridgeSections(nbFit.rows,[i5Fit.rows,native.get('i5-north-4').rows]),[a,b]=open.indices;
 const common=section('swr-e-street','shared-approach',commonRows),upper=[
   section('swr-e-street-nb','dry-before',nbFit.rows.slice(0,a+1)),
   section('swr-e-street-nb','open',open.rows),
   ...(open.continuation?[]:[section('swr-e-street-nb','dry-after',nbFit.rows.slice(b))])],
   street=section('swr-e-street-east','feeder',streetFit.rows),i5=section('swr-i5-north-east','feeder',i5Fit.rows);
 const parent=entry.parent.incoming.find(t=>t.road.id===coreId),end=parent.cut;
 // Keep the entire unchanged central inner curve beyond the new dry
 // premerge, including both exact endpoints of the short rail span.
 const corePins=[...new Set([cut,...core.structure.flatMap(s=>[s.from,s.to])
   .map(s=>core.rows.findIndex(r=>r[5]===s)).filter(i=>i>cut&&i<end),end])].sort((a,b)=>a-b);
 const coreParts=corePins.slice(1).map((i,j)=>{
   const rows=core.rows.slice(corePins[j],i+1),span=core.structure.find(s=>s.from<=rows[0][5]&&s.to>=rows.at(-1)[5]);
   if(!span)throw Error('Premerge core part crosses an unpinned structure boundary');
   return {...section(coreId,'kept-'+j,rows),structure:span.kind};
 });
 const parts=[common,...upper,street,i5,...coreParts],forkLeft='swr-e-street:fork-left',forkRight='swr-e-street:fork-right',
   signalNode=node(approach.id,1,0),pendingNode='swr-i5-north-3-compound:lane-5@'+nativeCut;
 const localGuides=[
   guide(common.id+'-left',signalNode,forkLeft,commonRows,0,0),
   guide(common.id+'-right',signalNode,forkRight,commonRows,0,w,'taper'),
   guide('swr-e-street-nb',forkLeft,node(oldNB.id,nbCut,0),nbFit.rows,0,0),
   guide(street.id,forkRight,node(coreId,cut,1),street.rows,0,0),
   guide(i5.id,pendingNode,node(coreId,cut,0),i5.rows,0,0),
   ...[-h,h].map((d,i)=>guide(coreId+'-kept-'+i,node(coreId,cut,i),node(coreId,end,i),core.rows.slice(cut,end+1),d,d))];
 const owners=[ [common],[common],upper,[street],[i5],coreParts,coreParts ];
 const contacts=localGuides.map((g,i)=>({id:g.id,...probeGuides([g],owners[i].map(p=>p.pavement.object))}));
 const oldCoreIds=new Set(parent.coreGuides.map(g=>g.id)),retainedNB=retainedGuides(oldNB,nbCut,oldNB.rows.length-2)[0];
 const allGuides=[...entry.allGuides.filter(g=>!oldCoreIds.has(g.id)),...localGuides,retainedNB];
 const previousSuperseded=new Set([...bank.supersededRoads,entry.entry.id,entry.parent.exit.id]),
   replaced=new Set([approach.id,'e-street-to-sr54-east',oldNB.id,'ramp-i5-sr54-1']);
 // No native road is deleted. The old NB continuation prefix and two
 // old feeders are named prospective replacements; H Street remains
 // on the retained screen and its whole pavement is protected.
 const retained=nativeRoads.flatMap(r=>{
   if(r.id===oldNB.id)return [{...r,rows:r.rows.slice(nbCut)}];
   if(r.id===entry.entry.id)return [{...r,rows:entry.entry.retainedRows}];
   if(r.id===entry.parent.exit.id)return [{...r,rows:entry.parent.exit.retainedRows}];
   const pair=bank.pairs.find(p=>p.native.id===r.id);
   if(pair)return [{...r,rows:pair.retainedRows}];
   return previousSuperseded.has(r.id)||replaced.has(r.id)?[]:[r];
 });
 const otherCore=projected.filter(r=>![coreId,'ramp-i5-sr54-1','e-street-to-sr54-east','sr54-east-receiver','sr54-west-approach'].includes(r.id));
 const screen=packed=>{
   const rows=p=>packed?p.pavement.rows:p.rows, hits=[],signalHits=[],coreHits=[],partHits=[],railHits=[],dry=[];
   for(let i=0;i<parts.length;i++){
     const p=parts[i],r=rows(p);
     // The existing E Street signal has an at-grade shared junction
     // footprint, not a grade-separated collision. Preserve and compare it.
     for(const n of retained){
       const hit=portRibbonOverlap(r,n.rows);
       if(hit.area<=.001)continue;
       const v={part:p.id,road:n.id,...hit};
       if(p===common&&['e-street-bridge','e-street-east'].includes(n.id))signalHits.push({...v,oldArea:portRibbonOverlap(approach.rows,n.rows).area});
       else hits.push(v);
     }
     for(const q of otherCore){
       const h=portRibbonOverlap(r,q.rows);if(h.area>.001)coreHits.push({part:p.id,road:q.id,...h});
     }
     for(const q of parts.slice(i+1)){
       const hit=portRibbonOverlap(r,rows(q));if(hit.area>1e-6)partHits.push({a:p.id,b:q.id,...hit});
     }
     for(const q of entry.parts){
       const hit=portRibbonOverlap(r,rows(q));if(hit.area>.001)coreHits.push({part:p.id,road:q.id,...hit});
     }
     const rh=portRibbonClearance(r,packed?rail.packed.rows:rail.source.rows,{aOverB:6.8,bOverA:5.713});
     if(rh.area>.001)railHits.push({part:p.id,...rh});
     const crest=r.map(v=>[...v.slice(0,6),v[6]+.65,v[7]+.65]);
     dry.push({part:p.id,waterArea:portRibbonOverlap(r,packed?water.fittedWater:water.water,Infinity).area,
       trailAreas:water.paths.map(q=>portRibbonOverlap(crest,bikeRibbon(packed?q.packed:q.raw,3.2),Infinity).area)});
   }
   return {hits,signalHits,coreHits,partHits,railHits,dry};
 };
 const start=common.rows.at(-1),target=core.rows[cut],last=coreParts.at(-1).rows.at(-1);
 const seams={forkLeft:seamGap(start,-start[6],upper[0].rows[0],-upper[0].rows[0][6]),
   forkInner:seamGap(upper[0].rows[0],h,street.rows[0],-h),
   forkRight:seamGap(start,start[7],street.rows[0],street.rows[0][7]),
   mergeLeft:seamGap(i5.rows.at(-1),-i5.rows.at(-1)[6],target,-target[6]),
   mergeInner:seamGap(i5.rows.at(-1),h,street.rows.at(-1),-h),
   mergeRight:seamGap(street.rows.at(-1),street.rows.at(-1)[7],target,target[7]),
   east:distance(last.slice(0,3),parent.fit.rows[0].slice(0,3))};
 const exteriorEdges=[{part:common.id,side:-1},{part:common.id,side:1},
   ...upper.flatMap(p=>[-1,1].map(side=>({part:p.id,side}))),
   {part:i5.id,side:-1},{part:street.id,side:1},...coreParts.flatMap(p=>[-1,1].map(side=>({part:p.id,side})))].map(e=>{
     const p=parts.find(p=>p.id===e.part);
     return {...e,points:p.pavement.rows.map(r=>point(r,e.side<0?-r[6]:r[7]))};
   });
 return {activation:false,parts,common,upper,street,i5,coreParts,core,localGuides,allGuides,retainedNB,
   signal,nbPort,exitPort,pendingNode,mainPort,mainNativeRows:main.rows,cut,end,nativeCut,nbCut,
   retainedNBRows:oldNB.rows.slice(nbCut),superseded:[...replaced],
   open,exteriorEdges,seams,raw:screen(false),fitted:screen(true),
   receipt:{fits:[commonFit,nbFit,streetFit,i5Fit].map(fitReceipt),verticalRelief:i5Fit.verticalRelief,taper:pathReceipt(localGuides[1]),contacts,
     triangles:parts.reduce((n,p)=>n+validateTerrain(p.pavement.object.terrain),0)},
   pending:['real sixth-lane I-5/H Street weave into the proposed outer socket','E Street NB retained-tail merge to fitted I-5 and signal turns',
     'southbound exit braid and southern parallel mainline ports','dry support, bridge and full authoritative collider ownership'],
   missingMovements:entry.missingMovements};
}
