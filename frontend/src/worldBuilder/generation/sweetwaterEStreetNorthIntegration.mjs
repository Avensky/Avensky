// Held pack/graph composition of E Street NB to the real northern I-5 port.
// No installed objects, navigation, signs, terrain or colliders are changed.
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {buildSweetwaterRegionalWaterway} from './sweetwaterRegionalWaterway.mjs';
import {buildSweetwaterEasternAdapters,bikeRibbon,completeWaterway} from './sweetwaterEasternAdapters.mjs';
import {buildSweetwaterEastboundEntry} from './sweetwaterEastboundEntry.mjs';
import {buildSweetwaterRegionalRail} from './sweetwaterRegionalRail.mjs';
import {buildSweetwaterEStreetPremerge} from './sweetwaterEStreetPremerge.mjs';
import {buildSweetwaterSouthernNorthbound} from './sweetwaterSouthernNorthbound.mjs';
import {buildSweetwaterHighEStreetBraid} from './sweetwaterHighEStreetBraid.mjs';
import {fitSweetwaterEStreetNorthSource} from './sweetwaterEStreetNorthMerge.mjs';
import {section,guide,pathReceipt,probeGuides} from './sweetwaterEastboundExit.mjs';
import {portRibbonOverlap,portRibbonClearance} from './sweetwaterRegionalPorts.mjs';
import {validateTerrain} from '../document/terrainGrid.ts';

const w=3.65,coreId='i5-north-core',innerId='ramp-i5-sr54-3',oldId='e-street-to-i5-north';
const node=(id,k,i)=>id+':lane-'+i+'@'+k, lane=i=>(i-1.5)*w, pair=i=>(i-.5)*w;
const at=(r,d)=>[r[0]+d*r[3],r[1],r[2]+d*r[4]],gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const window=(r,a,b)=>r.filter(p=>p[5]>=a-1e-8&&p[5]<=b+1e-8);
const make=(id,tag,rows,structure,opts)=>({...section(id,tag,rows,opts),structure,fillAllowed:false});
const refParts=(road,start,end)=>{
 const pins=[start,...road.structure.flatMap(s=>[s.from,s.to]).map(s=>road.rows.findIndex(r=>r[5]===s))
   .filter(k=>start<k&&k<end),end].filter((v,i,a)=>a.indexOf(v)===i).sort((a,b)=>a-b);
 return pins.slice(1).map((k,i)=>{
   const rows=road.rows.slice(pins[i],k+1),span=road.structure.find(s=>s.from<=rows[0][5]&&s.to>=rows.at(-1)[5]);
   if(!span)throw Error('Unpinned reference structure '+road.id);
   return make(road.id,'retained-'+pins[i]+'-'+k,rows,span.kind);
 });
};

export function buildSweetwaterEStreetNorthIntegration(nativeRoads,plan=buildSweetwaterReferencePlan(),
 water=buildSweetwaterRegionalWaterway(plan),bank=buildSweetwaterEasternAdapters(nativeRoads,plan,water),
 entry=buildSweetwaterEastboundEntry(nativeRoads,plan,water,bank),rail=buildSweetwaterRegionalRail(nativeRoads,plan,water,bank,entry),
 pre=buildSweetwaterEStreetPremerge(nativeRoads,plan,water,bank,entry,rail),
 nb=buildSweetwaterSouthernNorthbound(nativeRoads,plan,water,bank,entry,rail,pre),
 braid=buildSweetwaterHighEStreetBraid(nativeRoads,plan,water,bank,entry,rail,pre,nb)){
 const source=fitSweetwaterEStreetNorthSource(pre.nbPort,plan,nb.coreCut),{core,coreCut,mergeIndex,dropStart,dropEnd}=source,
   ref=projectSweetwaterReferencePlan(plan),referenceInner=ref.find(r=>r.id===innerId),west=bank.tails.find(t=>t.road.id===innerId),
   north=braid.direct.north.north,northEnd=core.rows.length-1,innerEnd=referenceInner.rows.length-1,
   nativeNorth=nativeRoads.find(r=>r.id===north.receipt.nativeRoadId),nativeCut=north.receipt.nativeRow,nativeEnd=nativeNorth.rows.length-2;
 // The old sampled endpoint normal differs from the straight compound
 // cross-section by less than a tenth of a millimetre at lane centres.
 // Pin the local bank's FINAL normal and centre to the actual receiving
 // cross-section; no preceding reference row or lane width changes.
 const oldTip=referenceInner.rows.at(-1),mouth=north.source.rows[0],tip=[...at(mouth,3*w),...mouth.slice(3,5),...oldTip.slice(5)];
 const inner={...referenceInner,rows:[...referenceInner.rows.slice(0,-1),tip]};
 const mouthCorrection={centre:gap(oldTip.slice(0,3),tip.slice(0,3)),left:gap(at(oldTip,-oldTip[6]),at(tip,-tip[6])),right:gap(at(oldTip,oldTip[7]),at(tip,tip[7]))};
 if(Math.max(...Object.values(mouthCorrection))>.001)throw Error('North compound inner endpoint changed');
 const feeder=source.rampRows.map((r,i)=>make('swr-e-north','open-'+i,r,'bridge-reservation',i===0?{preserveHead:12}:i===2?{preserveTail:12}:undefined));
 const coreParts=[make(coreId,'south-dry',window(source.before,coreCut,446),'embankment-candidate'),
   make(coreId,'river-bridge',window(source.before,446,578),'bridge'),
   make(coreId,'north-dry-before-merge',window(source.before,578,mergeIndex),'embankment-candidate',{preserveTail:12}),
   make(coreId,'five-to-four-recovery',source.after,'embankment-candidate',{preserveHead:12})];
 const innerParts=refParts(inner,west.localCut,innerEnd);
 const lower=ref.find(r=>r.id==='ramp-i5-sr54-2'),lowerCut=entry.parent.incoming.find(t=>t.road.id===lower.id).cut,
   lowerParts=refParts(lower,0,lowerCut);
 const parts=[...feeder,...coreParts,...innerParts],guides=[],owners=[];
 const add=(id,from,to,rows,a,b,kind,part)=>{guides.push(guide(id,from,to,rows,a,b,kind));owners.push(part);};
 const rampStart=node(oldId,pre.nbCut,0),rampNode=i=>'swr-e-north:mid-'+i,mergeNode=i=>node(coreId,mergeIndex,i);
 for(const [i,p] of feeder.entries())add(p.id,i===0?rampStart:rampNode(i),i===2?mergeNode(4):rampNode(i+1),p.rows,0,0,'travel',p);
 // The original straight NB datum has four continuous lanes across both
 // exact river endpoints. Changes stay between adjacent lanes and are
 // split at shared vertices. The fifth lane exists only at the merge.
 const pins=[coreCut,446,512,578,629,mergeIndex,dropStart,dropEnd,798,842,northEnd];
 for(let k=0;k<pins.length-1;k++){
   const a=pins[k],b=pins[k+1],part=coreParts.find(p=>p.rows[0][5]<=a+1e-8&&p.rows.at(-1)[5]>=b-1e-8),rows=window(part.rows,a,b);
   for(let i=0;i<(a===mergeIndex?5:4);i++){
     add('swr-nb-core-'+a+'-'+i,node(coreId,a,i),node(coreId,b,i),rows,lane(i),lane(i),'travel',part);
     if(i<4&&b-a>=40)for(const j of [i-1,i+1].filter(j=>j>=0&&j<4))
       add('swr-nb-core-change-'+a+'-'+i+'-'+j,node(coreId,a,i),node(coreId,b,j),rows,lane(i),lane(j),'lane-change',part);
   }
 }
 add('swr-e-north-aux-drop',node(coreId,dropStart,4),node(coreId,dropEnd,3),window(source.after,dropStart,dropEnd),lane(4),lane(3),'taper',coreParts.at(-1));
 // The retained western inner curve is still exactly the reference road
 // between the previously fitted actual bank and compound northern port.
 for(let k=0;k<innerParts.length;k++){
   const p=innerParts[k],a=inner.rows.indexOf(p.rows[0]),b=inner.rows.indexOf(p.rows.at(-1));
   for(let i=0;i<2;i++){
     add('swr-inner-north-'+k+'-'+i,node(innerId,a,i),node(innerId,b,i),p.rows,pair(i),pair(i),'travel',p);
     if(p.rows.at(-1)[5]-p.rows[0][5]>65)for(const j of [1-i])
       add('swr-inner-north-change-'+k+'-'+i,node(innerId,a,i),node(innerId,b,j),p.rows,pair(i),pair(j),'lane-change',p);
   }
 }
 // Join the actual six-to-four adapter using its existing endpoint IDs
 // normalized once. Its original taper geometry remains unchanged.
 const aliases=new Map([...Array.from({length:4},(_,i)=>[coreId+':'+i,node(coreId,northEnd,i)]),
   ...Array.from({length:2},(_,i)=>[innerId+':'+i,node(innerId,innerEnd,i)]),
   ...Array.from({length:4},(_,i)=>[nativeNorth.id+':'+i,node(nativeNorth.id,nativeCut,i)])]);
 const northGuides=north.laneGuides.map(g=>({...g,from:aliases.get(g.from)??g.from,to:aliases.get(g.to)??g.to}));
 // A change after the last auxiliary taper and two changes on the
 // retained straight approach provide a route to every native lane.
 // No change is offered during the untouched tight native compound bend.
 const nativePins=[nativeCut,40,53,nativeEnd];
 const nativeParts=nativePins.slice(1).map((b,i)=>make(nativeNorth.id,'retained-window-'+i,nativeNorth.rows.slice(nativePins[i],b+1),'retained-native'));
 const adapterRows=window(north.source.rows,north.source.knots.at(-2),north.source.knots.at(-1));
 for(let i=0;i<4;i++)for(const j of [i-1,i+1].filter(j=>j>=0&&j<4))
   add('swr-nb-north-change-'+i+'-'+j,'north:lane-'+i+':station-4',node(nativeNorth.id,nativeCut,j),adapterRows,lane(i),lane(j),'lane-change',[ {pavement:north.pavement},nativeParts[0] ]);
 for(const [k,p] of nativeParts.entries())for(let i=0;i<4;i++)for(const j of (k===0?[i]:[i-1,i,i+1]).filter(j=>j>=0&&j<4))
   add('swr-nb-native-'+k+'-'+i+'-'+j,node(nativeNorth.id,nativePins[k],i),node(nativeNorth.id,nativePins[k+1],j),p.rows,lane(i),lane(j),i===j?'travel':'lane-change',p);
 const allGuides=[...braid.allGuides.filter(g=>g.id!==pre.retainedNB.id),...west.guides,...northGuides,...guides];
 const contacts=guides.map((g,i)=>({id:g.id,...probeGuides([g],[owners[i]].flat().map(p=>p.pavement.object)),...pathReceipt(g)}));
 const nodes=new Map(),nodeSeams=[];
 for(const g of allGuides)for(const [id,p] of [[g.from,g.points[0].point],[g.to,g.points.at(-1).point]]){
   if(nodes.has(id))nodeSeams.push({id,gap:gap(nodes.get(id),p)});else nodes.set(id,p);
 }
 // Compare complete envelopes against the currently composed held parts.
 // Explicitly separate legacy installed replacements from protected ones.
 const superseded=new Set([...bank.supersededRoads,entry.entry.id,entry.parent.exit.id,...pre.superseded,
   'i5-north-3','i5-north-4','i5-north-4-after-e-merge','i5-north-5-merge','i5-north-5-taper','i5-south-approach',
   'i5-south-2','i5-south-e-approach','i5-south-braid','i5-south-3','i5-south-taper','ramp-sr54-i5-landing','ramp-sr54-e-street','ramp-i5-e-street']);
 const sb=braid.direct.sb,otherNorth=braid.direct.north.south,signalId='ramp-e-street-signal';
 const protectedRoads=nativeRoads.flatMap(r=>{
   if(r.id===signalId)return [{...r,rows:r.rows.slice(braid.signalCut)}];
   if(r.id==='i5-south-4')return [{...r,rows:sb.oldMain}];
   if(r.id==='ramp-h-i5-off-s')return [{...r,rows:sb.oldH}];
   if(r.id==='i5-north-2')return [{...r,rows:nb.oldMain}];
   if(r.id==='ramp-h-i5-on-n')return [{...r,rows:nb.oldH}];
   if(r.id===entry.entry.id)return [{...r,rows:entry.entry.retainedRows}];
   if(r.id===entry.parent.exit.id)return [{...r,rows:entry.parent.exit.retainedRows}];
   if(r.id===otherNorth.receipt.nativeRoadId)return [{...r,rows:r.rows.slice(0,otherNorth.receipt.nativeRow+1)}];
   if(r.id===nativeNorth.id)return [{...r,rows:r.rows.slice(nativeCut)}];
   const pair=bank.pairs.find(p=>p.native.id===r.id);if(pair)return [{...r,rows:pair.retainedRows}];
   return superseded.has(r.id)?[]:[r];
 });
 const pendingLegacy=nativeRoads.flatMap(r=>r.id===oldId?[{...r,rows:pre.retainedNBRows}]:superseded.has(r.id)?[r]:[]);
 const others=[...braid.parts,...braid.retainedParts,braid.prior,...nb.parts,...pre.parts,...entry.parts,...lowerParts];
 const westTails=bank.pairs.find(p=>p.direction==='west').tails;
 const screen=packed=>{
   const rows=p=>packed?p.pavement.rows:p.rows,protectedHits=[],candidateHits=[],partHits=[],legacyHits=[],railHits=[],corridors=[];
   const nRows=p=>packed?p.pavement.retainedRows.map(i=>p.source.rows[i]):p.source.rows;
   for(const [i,p] of parts.entries()){
     const r=rows(p),check=(list,dest,read)=>{
       for(const q of list){const h=portRibbonOverlap(r,read(q));if(h.area>1e-5)dest.push({part:p.id,road:q.id,...h});}
     };
     check(protectedRoads,protectedHits,q=>q.rows);check(others,candidateHits,rows);
     check(westTails,candidateHits,p=>packed?p.pavement.rows:p.fit.rows);
     check([north,otherNorth],candidateHits,nRows);check(parts.slice(i+1),partHits,rows);
     check(pendingLegacy,legacyHits,q=>q.rows);
     const h=portRibbonClearance(r,packed?rail.packed.rows:rail.source.rows,{aOverB:6.8,bOverA:5.713});
     if(h.area>1e-5)railHits.push({part:p.id,...h});
     corridors.push({part:p.id,structure:p.structure,fillAllowed:p.fillAllowed,waterArea:portRibbonOverlap(r,completeWaterway(water,packed),Infinity).area,
       trails:water.paths.map(q=>portRibbonOverlap(r,bikeRibbon(packed?q.packed:q.raw,plan.bike.width),4-1e-6))});
   }
   return {protectedHits,candidateHits,partHits,legacyHits,railHits,corridors};
 };
 const seam=(a,da,b,db)=>gap(at(a,da),at(b,db));
 const edgeSeams={};
 const same=(id,a,b)=>{edgeSeams[id+'-left']=seam(a,-a[6],b,-b[6]);edgeSeams[id+'-right']=seam(a,a[7],b,b[7]);};
 const first=p=>p.pavement.rows[0],last=p=>p.pavement.rows.at(-1);
 same('E-native-cut',last(pre.upper.at(-1)),first(feeder[0]));
 for(let i=1;i<feeder.length;i++)same('E-mid-'+i,last(feeder[i-1]),first(feeder[i]));
 same('southern-main',last(nb.out),first(coreParts[0]));
 for(let i=1;i<coreParts.length-1;i++)same('main-structure-'+i,last(coreParts[i-1]),first(coreParts[i]));
 const a=last(coreParts[2]),b=last(feeder[2]),m=first(coreParts[3]),t=last(coreParts[3]),u=last(innerParts.at(-1));
 edgeSeams.mergeLeft=seam(a,-a[6],m,-m[6]);edgeSeams.mergeInner=seam(a,a[7],b,-b[6]);edgeSeams.mergeRight=seam(b,b[7],m,m[7]);
 same('west-adapter',west.pavement.rows.at(-1),first(innerParts[0]));
 for(let i=1;i<innerParts.length;i++)same('inner-structure-'+i,last(innerParts[i-1]),first(innerParts[i]));
 edgeSeams.northLeft=seam(t,-t[6],mouth,-mouth[6]);edgeSeams.northInner=seam(t,t[7],u,-u[6]);edgeSeams.northRight=seam(u,u[7],mouth,mouth[7]);
 same('real-north-port',north.source.rows.at(-1),nativeNorth.rows[nativeCut]);
 const crossing=(packed)=>{
   const rows=p=>packed?p.pavement.rows:p.rows;
   return {overLower:portRibbonClearance(rows(feeder[1]),rows(lowerParts.find(p=>p.structure==='bridge')),{aOverB:5.95,bOverA:5.95}),
     underHigh:portRibbonClearance(rows(feeder[2]),rows(braid.prior),{aOverB:5.95,bOverA:5.95})};
 };
 // Edge lines are a synchronized input to the existing barrier owner;
 // don't turn shared merge/gore lines into continuous physical rails.
 const edgeGuides=parts.flatMap(p=>[-1,1].map(side=>({part:p.id,side,points:p.pavement.rows.map(r=>at(r,side<0?-r[6]:r[7]))})));
 const outgoing=new Map();
 for(const g of allGuides){if(!outgoing.has(g.from))outgoing.set(g.from,[]);outgoing.get(g.from).push(g);}
 const terminals=start=>{
   const seen=new Set([start]),q=[start],end=[];
   while(q.length){const id=q.shift(),next=outgoing.get(id)??[];if(!next.length)end.push(id);
     for(const g of next)if(!seen.has(g.to)){seen.add(g.to);q.push(g.to);}}
   return end;
 };
 const westPort=bank.pairs.find(p=>p.direction==='west'),westFork=Array.from({length:4},(_,i)=>{
   const from=node(westPort.native.id,westPort.cut,i),branches=(outgoing.get(from)??[]).map(g=>{
     const ends=terminals(g.to),n=ends.some(v=>v.startsWith(nativeNorth.id+':')),s=ends.some(v=>v.startsWith('i5-south-4:'));
     if(n===s)throw Error('Unresolved western terminal sign direction '+g.id);
     return {id:g.id,to:g.to,receivingRoadId:n?nativeNorth.id:'i5-south-4',direction:n?'N':'S'};
   });
   if(!branches.length)throw Error('Missing western lane choice '+from);
   return {lane:i,from,branches};
 });
 // A terminal SR-54 system fork has two directions, not a through lane
 // drop. Reuse the public guide planner at activation; no independent
 // sign geometry, new route disclosure or sign on the E Street merge.
 const signage={westFork:{from:westPort.native.id,nativeRow:westPort.cut,station:westPort.native.rows[westPort.cut][5],lanes:westFork,exitOnly:false,
   choices:[...new Set(westFork.flatMap(l=>l.branches.map(b=>'I-5 '+b.direction)))],advanceRequiresRealLaneGraph:true},eStreetNorthMerge:{separateExit:false,exitOnly:false},
   pending:['Attach retained upstream native lane graph and reconcile remaining I-805 NB to SR-54 W movement',
     'Existing guide generator must fit the advance and gore confirmations to the real branch lanes and verify readability and clearance']};
 return {activation:false,source,parts,feeder,coreParts,innerParts,lowerParts,nativeParts,north,northGuides,west,braid,guides,allGuides,
   nativeCut,nativeEnd,pins,nativePins,edgeGuides,edgeSeams,signage,raw:screen(false),fitted:screen(true),crossings:{raw:crossing(false),fitted:crossing(true)},
   receipt:{contacts,nodeSeams,mouthCorrection,triangles:parts.reduce((n,p)=>n+validateTerrain(p.pavement.object.terrain),0)},
   missingMovements:braid.missingMovements,pending:['Review all packed clearance and node receipts; actual structural/terrain/collision ownership',
     'I-805 NB to SR-54 W movement, signal and real native transitions', 'Actual reference-aligned runtime renders and all movement replay']};
}
