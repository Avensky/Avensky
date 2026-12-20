// Held I-805 SB -> SR-54 W source trial. A clear isolated arch is NOT
// an accepted merge: the adjacent real I-805 SB exit must remain playable.
import {buildSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {buildSweetwaterRegionalWaterway} from './sweetwaterRegionalWaterway.mjs';
import {buildSweetwaterEasternAdapters,completeWaterway,bikeRibbon} from './sweetwaterEasternAdapters.mjs';
import {buildSweetwaterEastboundEntry} from './sweetwaterEastboundEntry.mjs';
import {buildSweetwaterRegionalRail} from './sweetwaterRegionalRail.mjs';
import {buildSweetwaterEStreetPremerge} from './sweetwaterEStreetPremerge.mjs';
import {buildSweetwaterSouthernNorthbound,withKnots} from './sweetwaterSouthernNorthbound.mjs';
import {buildSweetwaterEStreetNorthIntegration} from './sweetwaterEStreetNorthIntegration.mjs';
import {section,guide,fitReceipt,probeGuides,pathReceipt} from './sweetwaterEastboundExit.mjs';
import {ribbonPort,fitSweetwaterPort,portRibbonOverlap,portRibbonClearance} from './sweetwaterRegionalPorts.mjs';
import {validateTerrain} from '../document/terrainGrid.ts';

const w=3.65,h=w/2,opts={minRadius:45,maxGrade:.08};
const id='ramp-i805-sr54-4',exitId='ramp-i805-sr54-8',cut=9,mergeRow=9;
const ease=t=>(t=Math.max(0,Math.min(1,t)),t*t*t*(10+t*(-15+6*t)));
const at=(r,d)=>[r[0]+d*r[3],r[1],r[2]+d*r[4]];
const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
function intermediate(plan,x,y,z,heading,curvature){
 const {origin:[ox,oz],east:[ex,ez],south:[sx,sz]}=plan.localFrame,t=heading*Math.PI/180;
 return {point:[ox+x*ex+z*sx,y,oz+x*ez+z*sz],tangent:[Math.cos(t)*ex+Math.sin(t)*sx,Math.cos(t)*ez+Math.sin(t)*sz],
   curvature,grade:.06,lanes:1,left:3.2,right:3.2};
}
function auxiliary(p){
 const d=2.5*w,f=1-p.curvature*d,n=[-p.tangent[1],p.tangent[0]];
 if(f<=0)throw Error('West feeder offset folds');
 return {...p,point:[p.point[0]+d*n[0],p.point[1],p.point[2]+d*n[1]],grade:p.grade/f,curvature:p.curvature/f,lanes:1,left:h,right:h+3};
}
function arch(plan,start,target,mid){
 const a=fitSweetwaterPort(start,mid,opts),b=fitSweetwaterPort(mid,target,opts);
 if(!a.accepted||!b.accepted)throw Error('West feeder trial no longer fits');
 const rows=b.rows.map(r=>[...r.slice(0,6),h+(mid.left-h)*(1-ease((r[5]-b.length+60)/45)),r[7]]);
 return {fits:[a,b],rows:[a.rows,rows],metrics:[a,b].map(fitReceipt)};
}
const open=(tag,rows,opts)=>({...section('swr-west-feeder-trial',tag,rows,opts),structure:'bridge-reservation',fillAllowed:false});
const hits=(rows,others,read=q=>q.rows)=>others.flatMap(q=>{
 const v=portRibbonOverlap(rows,read(q));return v.area>1e-5?[{road:q.id,...v}]:[];
});
export function buildSweetwaterWestboundFeeder(nativeRoads,plan=buildSweetwaterReferencePlan(),
 water=buildSweetwaterRegionalWaterway(plan),bank=buildSweetwaterEasternAdapters(nativeRoads,plan,water),
 entry=buildSweetwaterEastboundEntry(nativeRoads,plan,water,bank),rail=buildSweetwaterRegionalRail(nativeRoads,plan,water,bank,entry),
 pre=buildSweetwaterEStreetPremerge(nativeRoads,plan,water,bank,entry,rail),
 nb=buildSweetwaterSouthernNorthbound(nativeRoads,plan,water,bank,entry,rail,pre),
 parent=buildSweetwaterEStreetNorthIntegration(nativeRoads,plan,water,bank,entry,rail,pre,nb)){
 const road=id=>{const r=nativeRoads.find(r=>r.id===id);if(!r)throw Error('Missing native road '+id);return r;};
 const ramp=road(id),exit=road(exitId),a=road('sr54-west-5'),b=road('sr54-west-6');
 // Verify the physical direction against shared I-805 graph nodes, not
 // the previous prose assumption (both ramps use the southbound graph).
 const direction={entryFrom:ramp.from,entryTo:ramp.to,exitFrom:exit.from,exitTo:exit.to,
   entryDirection:'S',exitDirection:'S',retainedNorthEntry:road('ramp-i805-sr54-2').from};
 if(!ramp.from.startsWith('i805:forward:')||!exit.to.startsWith('i805:forward:')||
   road('i805-south-2').to!==ramp.from||road('i805-south-3').from!==ramp.from||
   a.to!==exit.from||b.from!==exit.from||!direction.retainedNorthEntry.startsWith('i805:reverse:'))
   throw Error('Westbound native directed junction changed');
 const start=ribbonPort(ramp,cut),mouth=ribbonPort(a,mergeRow),target=auxiliary(mouth);
 const trial=arch(plan,start,target,intermediate(plan,414,18.713525039103537,-280,80,.016));
 const parts=trial.rows.map((r,i)=>open('arch-'+i,r,i?{preserveTail:12}:{preserveHead:12}));
 const late=arch(plan,start,auxiliary(ribbonPort(b,2)),intermediate(plan,414,18.065255567853274,-290,80,.016));
 const lateParts=late.rows.map((r,i)=>open('late-'+i,r));
 // Diagnose the receiving section as a coupled carrier, not a disconnected
 // arch endpoint. Retain all existing lane-centre coordinates. The fifth
 // lane is fully open at the proposed entry, then tapers over 60 m.
 const ms=mouth.station,exitStation=a.rows.at(-2)[5],forkRow=bank.pairs.find(p=>p.direction==='west').cut,
   carrier=[...a.rows.slice(1,-2),...b.rows.slice(1,forkRow+1).map(r=>[...r.slice(0,5),r[5]+exitStation,...r.slice(6)])];
 const stations=[ms-55,ms-15,ms,exitStation,ms+10,ms+70].filter(s=>s>=carrier[0][5]&&s<=carrier.at(-1)[5]);
 const dense=withKnots(carrier,stations),before=dense.filter(r=>r[5]<=ms+1e-8)
   .map(r=>[...r.slice(0,7),2*w+3*(1-ease((r[5]-ms+55)/40))]),
   after=dense.filter(r=>r[5]>=ms-1e-8)
   .map(r=>[...r.slice(0,7),2*w+3+w*(1-ease((r[5]-ms-10)/60))]);
 const receiver=[section('swr-west-feeder-trial','receiver-before',before),section('swr-west-feeder-trial','receiver-after',after)];
 const {braid,north}=parent,sb=braid.direct.sb,otherNorth=braid.direct.north.south;
 const superseded=new Set([...bank.supersededRoads,entry.entry.id,entry.parent.exit.id,...pre.superseded,
   'i5-north-3','i5-north-4','i5-north-4-after-e-merge','i5-north-5-merge','i5-north-5-taper','i5-south-approach',
   'i5-south-2','i5-south-e-approach','i5-south-braid','i5-south-3','i5-south-taper','ramp-sr54-i5-landing','ramp-sr54-e-street','ramp-i5-e-street','e-street-to-i5-north']);
 const protectedRoads=nativeRoads.flatMap(r=>{
   if(r.id===id)return [{...r,rows:r.rows.slice(0,cut+1)}];
   if(r.id===a.id||r.id===b.id)return []; // tested as receiving windows
   if(r.id==='ramp-e-street-signal')return [{...r,rows:r.rows.slice(braid.signalCut)}];
   if(r.id==='i5-south-4')return [{...r,rows:sb.oldMain}];
   if(r.id==='ramp-h-i5-off-s')return [{...r,rows:sb.oldH}];
   if(r.id==='i5-north-2')return [{...r,rows:nb.oldMain}];
   if(r.id==='ramp-h-i5-on-n')return [{...r,rows:nb.oldH}];
   if(r.id===entry.entry.id)return [{...r,rows:entry.entry.retainedRows}];
   if(r.id===entry.parent.exit.id)return [{...r,rows:entry.parent.exit.retainedRows}];
   if(r.id===otherNorth.receipt.nativeRoadId)return [{...r,rows:r.rows.slice(0,otherNorth.receipt.nativeRow+1)}];
   if(r.id===north.receipt.nativeRoadId)return [{...r,rows:r.rows.slice(parent.nativeCut)}];
   const pair=bank.pairs.find(p=>p.native.id===r.id);if(pair)return [{...r,rows:pair.retainedRows}];
   return superseded.has(r.id)?[]:[r];
 });
 const composed=[...parent.parts,...braid.parts,...braid.retainedParts,braid.prior,...nb.parts,...pre.parts,...entry.parts,...parent.lowerParts];
 const tails=bank.pairs.find(p=>p.direction==='west').tails;
 const screen=packed=>{
   const rows=p=>packed?p.pavement.rows:p.rows,report=p=>({
     part:p.id,native:hits(rows(p),protectedRoads),composed:hits(rows(p),composed,rows),
     tails:hits(rows(p),tails,q=>packed?q.pavement.rows:q.fit.rows),
     northAdapters:hits(rows(p),[north,otherNorth],q=>packed?q.pavement.retainedRows.map(i=>q.source.rows[i]):q.source.rows),
     receiving:hits(rows(p),receiver,rows),
     rail:portRibbonClearance(rows(p),packed?rail.packed.rows:rail.source.rows,{aOverB:6.8,bOverA:5.713}),
     waterArea:portRibbonOverlap(rows(p),completeWaterway(water,packed),Infinity).area,
     trails:water.paths.map(q=>portRibbonOverlap(rows(p),bikeRibbon(packed?q.packed:q.raw,plan.bike.width),4-1e-6))
   });
   return {feeder:parts.map(report),lateExitOverlap:lateParts.map(p=>({part:p.id,...portRibbonOverlap(rows(p),exit.rows)})),
     archSeam:portRibbonOverlap(rows(parts[0]),rows(parts[1])),
     receiverExitOverlap:receiver.map(p=>({part:p.id,...portRibbonOverlap(rows(p),exit.rows)})),
     existingExitOverlap:portRibbonOverlap(dense.filter(r=>r[5]>=ms-1e-8),exit.rows)};
 };
 const end=parts[1].pavement.rows.at(-1),beforeEnd=receiver[0].pavement.rows.at(-1),afterStart=receiver[1].pavement.rows[0],
   seams={native:gap(at(ramp.rows[cut],-ramp.rows[cut][6]),at(parts[0].pavement.rows[0],-parts[0].rows[0][6])),
     mid:gap(at(parts[0].rows.at(-1),3.2),at(parts[1].rows[0],3.2)),
     mergeInner:gap(at(beforeEnd,beforeEnd[7]),at(end,-end[6])),mergeOuter:gap(at(afterStart,afterStart[7]),at(end,end[7]))};
 // These are locally probed trial guides only. Never append to allGuides
 // until a real exit/merge lane graph and the upstream transitions exist.
 const trialGuides=parts.map((p,i)=>guide(p.id,i?'trial:mid':id+':lane-0@'+cut,i?'trial:unresolved-mouth':'trial:mid',p.rows,0,0));
 const contact=trialGuides.map((g,i)=>({id:g.id,...probeGuides([g],[parts[i].pavement.object]),...pathReceipt(g)}));
 return {activation:false,accepted:false,reason:'coupled receiving carrier and retained exit conflict',direction,parts,lateParts,receiver,
   raw:screen(false),fitted:screen(true),seams,trialGuides,allGuides:parent.allGuides,missingMovements:parent.missingMovements,
   receipt:{fits:trial.metrics,lateFits:late.metrics,contact,triangles:parts.reduce((n,p)=>n+validateTerrain(p.pavement.object.terrain),0),
     mergeToExitDistance:exitStation-ms,mergeToForkDistance:carrier.at(-1)[5]-ms},
   signage:{entryIsExit:false,exit:{roadId:exitId,direction:'S',preserveExisting:true},pending:'Reconcile full directed receiving lanes before re-fitting the existing guide generator; no EXIT ONLY or new sign inferred from this trial.'}};
}
