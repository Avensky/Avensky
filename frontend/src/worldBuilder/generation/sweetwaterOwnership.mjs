// Held source composition only. The actual regional build MUST NOT import this
// while contact, terrain/support ownership, navigation and runtime gates are open.
import {adaptSouthBayRoads} from './southBayCorridors.ts';
import {buildSweetwaterReferencePlan} from './sweetwaterReferencePlan.mjs';
import {buildSweetwaterRegionalWaterway} from './sweetwaterRegionalWaterway.mjs';
import {buildSweetwaterEasternAdapters,fitPavement,completeWaterway,bikeRibbon} from './sweetwaterEasternAdapters.mjs';
import {buildSweetwaterEastboundEntry} from './sweetwaterEastboundEntry.mjs';
import {buildSweetwaterRegionalRail} from './sweetwaterRegionalRail.mjs';
import {buildSweetwaterEStreetPremerge} from './sweetwaterEStreetPremerge.mjs';
import {buildSweetwaterSouthernNorthbound} from './sweetwaterSouthernNorthbound.mjs';
import {buildSweetwaterEStreetNorthIntegration} from './sweetwaterEStreetNorthIntegration.mjs';
import {buildSweetwaterWesternDistributor} from './sweetwaterWesternDistributor.mjs';
import {portRibbonOverlap,portRibbonClearance} from './sweetwaterRegionalPorts.mjs';
import {pathReceipt} from './sweetwaterEastboundExit.mjs';
import {buildSweetwaterSurfaceIndex,conformSweetwaterGuide,simplifySweetwaterGuide,screenSweetwaterGuideTracks} from './sweetwaterGuideSurface.mjs';
import {planSweetwaterReplayCoverage} from './sweetwaterReplayCoverage.mjs';
import {validateTerrain} from '../document/terrainGrid.ts';
import {emptyLayout,parseLayout,layoutShapeCount,layoutShapeLimit} from '../document/layoutDocument.ts';

const triangles=objects=>objects.reduce((sum,o)=>sum+validateTerrain(o.terrain),0);
const unique=(values,label)=>{const m=new Map();for(const v of values){if(m.has(v.id))throw Error('Duplicate '+label+' '+v.id);m.set(v.id,v);}return m;};
const bounds=r=>r.reduce((a,q)=>[Math.min(a[0],q[0]-Math.max(q[6],q[7])),Math.min(a[1],q[2]-Math.max(q[6],q[7])),Math.max(a[2],q[0]+Math.max(q[6],q[7])),Math.max(a[3],q[2]+Math.max(q[6],q[7]))],[Infinity,Infinity,-Infinity,-Infinity]);
const intersects=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];

// The terminal distributor already defines the exact retained native rows in
// its clearance screen. Consume that same list; no second list of road cuts.
export function buildSweetwaterOwnership(nativeRoads=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan()){
 const water=buildSweetwaterRegionalWaterway(plan),bank=buildSweetwaterEasternAdapters(nativeRoads,plan,water),
   entry=buildSweetwaterEastboundEntry(nativeRoads,plan,water,bank),rail=buildSweetwaterRegionalRail(nativeRoads,plan,water,bank,entry),
   pre=buildSweetwaterEStreetPremerge(nativeRoads,plan,water,bank,entry,rail),nb=buildSweetwaterSouthernNorthbound(nativeRoads,plan,water,bank,entry,rail,pre),
   parent=buildSweetwaterEStreetNorthIntegration(nativeRoads,plan,water,bank,entry,rail,pre,nb),
   west=buildSweetwaterWesternDistributor(nativeRoads,plan,water,bank,entry,rail,pre,nb,parent),{braid,north}=parent,
   south=braid.direct.north.south;
 const groups={west:west.parts,north:parent.parts,braid:braid.parts,retained:braid.retainedParts,highPrefix:[braid.prior],
   southern:nb.parts,premerge:pre.parts,east:entry.parts,lower:parent.lowerParts,northAdapters:[north,south].map(p=>({
     ...p,roadId:p.direction==='north'?'i5-north-core':'i5-south-core',rows:p.source.rows,
     pavement:{...p.pavement,rows:p.pavement.retainedRows.map(i=>p.source.rows[i])}}))};
 const roads=Object.entries(groups).flatMap(([group,parts])=>parts.map(p=>{
   const from=p.rows[0][5],to=p.rows.at(-1)[5],declared=p.structure??(p.id.includes('-open')?'open-reservation':p.id.includes('-dry')?'dry-reservation':'unclassified');
   // Preserve the high prefix's internal, exact reference embankment/bridge
   // break. An unclassified or dry candidate does not grant fill permission.
   const spans=(p.spans??[{kind:declared,from,to}]).map(s=>({...s,fillAllowed:false}));
   if(spans[0].from!==from||spans.at(-1).to!==to||spans.some((s,i)=>s.to<=s.from||(i&&s.from!==spans[i-1].to)))
     throw Error('Missing structural interval '+p.id);
   return {id:p.id,roadId:p.roadId,group,rows:p.rows,packed:p.pavement.rows,object:p.pavement.object,spans};
 }));
 unique(roads,'candidate roadway');const originals=unique(nativeRoads,'native road'),retained=unique(west.protectedRoads,'retained road');
 const dispositions=nativeRoads.map(r=>{
   const q=retained.get(r.id);
   if(!q)return {id:r.id,action:'replace',sourceRows:r.rows.length};
   const first=r.rows.indexOf(q.rows[0]),last=first+q.rows.length-1;
   if(first<0||last>=r.rows.length||q.rows.some((v,i)=>v!==r.rows[first+i]))throw Error('Noncontiguous retained native road '+r.id);
   return {id:r.id,action:first===0&&last===r.rows.length-1?'preserve':'slice',sourceRows:r.rows.length,first,last};
 });
 if([...retained.keys()].some(id=>!originals.has(id)))throw Error('Unknown retained native road');
 const objects=[...roads.map(r=>r.object),...water.objects,...rail.deck];
 unique(objects,'candidate contact object');
 // Validate real two-column traffic geometry, rail deck and both trail/bed/bank
 // objects through the same document validator as installed world meshes.
 const patchLayout={...emptyLayout('binational_practice'),title:'Sweetwater held contact inventory',repeat:false,ground:false,objects};
 parseLayout(patchLayout);
 return {activation:false,roads,objects,dispositions,retainedRoads:west.protectedRoads,guides:west.allGuides,
   water,rail,bikeWidth:plan.bike.width,existingSignal:{raw:pre.raw.signalHits,packed:pre.fitted.signalHits},
   graph:{missingMovements:west.missingMovements,west:west.signage,eStreetNorthMerge:parent.signage.eStreetNorthMerge},
   pending:['resolve whole-composition contact and overlap defects','replace exact legacy terrain, aprons, girders, supports, water, rail and bike owners',
     'derive physical guardrails and signed navigation/exit-guide placement from installed directed graph','full-world shape/byte budget','native replay of all movements and transitions','actual overhead/oblique runtime reference comparisons']};
}

// World-space rows reconstructed from the ACTUAL serialized two-column mesh,
// never from a nominal radius or from the highest road in the whole scene.
function physicalRows(object){
 const {terrain:{columns,points},position,size,yaw}=object;
 if(columns!==2)throw Error('Expected roadway ribbon '+object.id);
 const c=Math.cos(yaw*Math.PI/180),s=Math.sin(yaw*Math.PI/180);
 const world=([x,y,z])=>[position[0]+c*x*size[0]+s*z*size[2],position[1]+y*size[1],position[2]-s*x*size[0]+c*z*size[2]];
 const rows=[];
 for(let i=0;i<points.length;i+=2){
   const a=world(points[i]),b=world(points[i+1]),dx=b[0]-a[0],dz=b[2]-a[2],w=Math.hypot(dx,dz);
   if(w<=0||Math.abs(a[1]-b[1])>1e-5)throw Error('Nonlevel native road section '+object.id);
   const r=[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,dx/w,dz/w,0,w/2,w/2];
   if(rows.length){const p=rows.at(-1);r[5]=p[5]+Math.hypot(r[0]-p[0],r[2]-p[2]);}rows.push(r);
 }
 return rows;
}

// A branch payload can describe the same map ID but a different physical
// source revision. A missing logical road or mismatched retained row
// interval prevents a road swap; whole-replacement mismatches are recorded.
export function inspectSweetwaterBaseline(candidate,layout,catalog){
 const byRoad=new Map(),objects=new Set(layout.objects.map(o=>o.id)),missingObjects=[];
 for(const [id,s] of Object.entries(catalog.sections)){
   if(!objects.has(id))missingObjects.push(id);
   const m=id.match(/-(\d+)-(\d+)$/);
   if(!byRoad.has(s.roadId))byRoad.set(s.roadId,[]);
   byRoad.get(s.roadId).push({id,first:m?Number(m[1]):null,last:m?Number(m[2]):null});
 }
 const mismatches=[];
 for(const d of candidate.dispositions){
   const sections=byRoad.get(d.id);
   if(!sections){mismatches.push({roadId:d.id,action:d.action,missingCatalog:true});continue;}
   sections.sort((a,b)=>a.first-b.first);
   if(sections[0].first!==0||sections.at(-1).last!==d.sourceRows-1||sections.some((s,i)=>s.first===null||s.last===null||(i&&s.first!==sections[i-1].last)))
     mismatches.push({roadId:d.id,action:d.action,catalogEnd:sections.at(-1).last,sourceEnd:d.sourceRows-1});
 }
 const blockers=mismatches.filter(m=>m.missingCatalog||m.action!=='replace');
 return {mapId:layout.map_id,title:layout.title,objects:layout.objects.length,catalogSections:Object.keys(catalog.sections).length,roadIds:byRoad.size,
   compatibleForHeldRoadSwap:layout.map_id==='binational_practice'&&!missingObjects.length&&!blockers.length,
   missingObjects,mismatches,blockers};
}

// Compare the proposed road-only replacement to an existing authored layout.
// Preserve every unrelated object verbatim. Sections crossing a cut get an
// exact new endpoint; a retained full section is NEVER silently refitted.
// No terrain/native scenery is deleted by this dry-run transaction.
export function planSweetwaterRoadSwap(candidate,installedLayout,catalog){
 const baseline=inspectSweetwaterBaseline(candidate,installedLayout,catalog);
 if(!baseline.compatibleForHeldRoadSwap)throw Error('Incompatible Sweetwater baseline: '+JSON.stringify(baseline));
 const old=unique(installedLayout.objects,'installed object'),byRoad=new Map(),state=new Map(candidate.dispositions.map(d=>[d.id,d])),ownerRoadIds=new Map();
 for(const [id,s] of Object.entries(catalog.sections)){
   const object=old.get(id);if(!object)throw Error('Installed road catalog object missing '+id);
   const m=id.match(/-(\d+)-(\d+)$/);if(!m&&state.has(s.roadId))throw Error('Installed source row interval missing '+id);
   if(!byRoad.has(s.roadId))byRoad.set(s.roadId,[]);
   byRoad.get(s.roadId).push({id,first:m?Number(m[1]):null,last:m?Number(m[2]):null,object});
 }
 const removed=[],retained=[],replacement=[],mismatches=[],cuts=[],sourceById=new Map(candidate.retainedRoads.map(r=>[r.id,r]));
 for(const [roadId,sections] of byRoad){
   const d=state.get(roadId);sections.sort((a,b)=>a.first-b.first);
   if(d&&(sections[0].first!==0||sections.at(-1).last!==d.sourceRows-1||sections.some((s,i)=>i&&s.first!==sections[i-1].last)))
     mismatches.push({roadId,catalogEnd:sections.at(-1).last,sourceEnd:d.sourceRows-1});
   if(!d||d.action==='preserve'){retained.push(...sections.map(s=>s.object));for(const s of sections)ownerRoadIds.set(s.id,roadId);continue;}
   for(const s of sections){
     if(d.action==='replace'||s.first>=d.last||s.last<=d.first){removed.push(s.id);continue;}
     if(s.first>=d.first&&s.last<=d.last){retained.push(s.object);ownerRoadIds.set(s.id,roadId);continue;}
     removed.push(s.id);
     const first=Math.max(d.first,s.first),last=Math.min(d.last,s.last),r=sourceById.get(roadId),
        rows=r.rows.slice(first-d.first,last-d.first+1);
     if(rows.length!==last-first+1||rows.length<2)throw Error('Invalid retained section cut '+s.id);
     const id='swr-retained-'+roadId+'-'+first+'-'+last;
     const pavement=fitPavement(id,rows),object=pavement.object;object.terrain.traffic=s.object.terrain.traffic;
     replacement.push(object);ownerRoadIds.set(id,roadId);cuts.push({roadId,oldId:s.id,id,first,last,retainedRows:pavement.indices.map(i=>i+first)});
   }
 }
 for(const d of candidate.dispositions)if(!byRoad.has(d.id))mismatches.push({roadId:d.id,missingCatalog:true,action:d.action});
 const removedIds=new Set(removed),newRoadObjects=[...candidate.roads.map(r=>r.object),...replacement];
 for(const r of candidate.roads)ownerRoadIds.set(r.id,r.roadId);
 const roadObjects=[...retained,...newRoadObjects];unique(roadObjects,'proposed road contact');
 const allObjects=[...installedLayout.objects.filter(o=>!removedIds.has(o.id)),...newRoadObjects];
 unique(allObjects,'proposed road-only world');
 // Inventory (not deletion permission) for the remaining world owners.
 const changed=candidate.dispositions.filter(d=>d.action!=='preserve').map(d=>d.id),affected=id=>changed.some(r=>id.includes('-'+r+'-')||id.endsWith('-'+r)),
   footprint=o=>{const [x,,z]=o.position,d=Math.hypot(o.size[0],o.size[2])/2;return [x-d,z-d,x+d,z+d];},
   local=candidate.objects.map(footprint),near=o=>local.some(b=>intersects(b,footprint(o)));
 const legacyReview=installedLayout.objects.flatMap(o=>{
   if(removedIds.has(o.id))return [];
   let group;
   if(/^south-bay-(grade-|river-(?:cap|pier|girder)-|pier-|seam-)/.test(o.id)&&affected(o.id))group='road-derived';
   else if(/^south-bay-(?:river-i5-bent-|sweetwater-north-bank)/.test(o.id))group='road-support-or-earthwork';
   else if(/^south-bay-river-trolley-|^south-bay-coast-rail-bench-/.test(o.id)&&near(o))group='rail';
   else if(/^south-bay-coast-(?:bike-|cycle-)/.test(o.id)&&near(o))group='bike';
   else if(/^south-bay-coast-(?:river-bank-|waterfront-|water-)/.test(o.id)&&near(o))group='waterway';
   else if(/^binational-(?:land|water)-/.test(o.id)&&near(o))group='regional-land-or-water-tile';
   if(!group)return [];
   return [{id:o.id,group,shapes:layoutShapeCount([o]),action:'review-cut-or-preserve'}];
 });
 return {activation:false,removed,retained,replacement,cuts,mismatches,roadObjects,ownerRoadIds,legacyReview,baseline,
   budget:{savedObjects:installedLayout.objects.length,savedShapes:layoutShapeCount(installedLayout.objects),
     removedRoadObjects:removed.length,addedRoadObjects:newRoadObjects.length,removedTriangles:triangles(removed.map(id=>old.get(id))),
     addedRoadTriangles:triangles(newRoadObjects),roadOnlyObjects:allObjects.length,roadOnlyShapes:layoutShapeCount(allObjects),
     shapeLimit:layoutShapeLimit(installedLayout),
     excluded:'New bank, bed, trails, rail, water, supports and guardrail ownership not applied. Saved world, not current full export.'}};
}

function overlapScreen(parts,others=[]){
 const a=parts.map(q=>({...q,box:bounds(q.rows)})),b=others.map(q=>({...q,box:bounds(q.rows)})),hits=[];
 const compare=(p,q,scope)=>{
   if(!intersects(p.box,q.box))return;
   const h=portRibbonOverlap(p.rows,q.rows);
   if(h.area>1e-8)hits.push({a:p.id,b:q.id,scope,...h});
 };
 for(let i=0;i<a.length;i++){for(const p of a.slice(i+1))compare(a[i],p,'candidate');for(const q of b)compare(a[i],q,'retained');}
 return {crossings:hits.length,conflicts:hits.filter(h=>h.conflictArea>1e-8).sort((a,b)=>b.conflictArea-a.conflictArea)};
}

export function guideContact(g,index){
 const spans=[],failures=[],observedOwners=new Set(),midpoint={samples:0,missing:0,offLevel:0,maxError:0,examples:[]};let samples=0,missing=0,offLevel=0,maxError=0;
 for(let i=0;i<g.points.length;i++){
   const v=g.points[i],normal=v.normal;
   if(!v.normal)throw Error('Guide must carry its authoritative cross-section normal '+g.id);
   for(const d of [0,-g.width/2+.05,g.width/2-.05]){
     const q=[v.point[0]+d*normal[0],v.point[1],v.point[2]+d*normal[1]],hit=index(q),valid=hit&&hit.error<=.01;
     samples++;if(!hit)missing++;else{maxError=Math.max(maxError,hit.error);if(!valid)offLevel++;}
     if(valid)observedOwners.add(hit.id);
     if(!valid&&failures.length<4)failures.push({index:i,offset:d,point:q,hit});
     if(d===0){const owner=valid?hit.id:null,prior=spans.at(-1);
       if(prior&&prior.owner===owner)prior.last=i;else spans.push({owner,first:i,last:i});}
   }
   // Test the actual linear navigation segment as well as its source knots.
   if(i+1<g.points.length){
     const next=g.points[i+1],p=v.point.map((x,j)=>(x+next.point[j])/2),nx=normal[0]+next.normal[0],nz=normal[1]+next.normal[1],n=Math.hypot(nx,nz);
     for(const d of [0,-g.width/2+.05,g.width/2-.05]){
       const q=[p[0]+d*nx/n,p[1],p[2]+d*nz/n],hit=index(q);midpoint.samples++;
       if(!hit)midpoint.missing++;else{midpoint.maxError=Math.max(midpoint.maxError,hit.error);if(hit.error>.01)midpoint.offLevel++;}
       if((!hit||hit.error>.01)&&midpoint.examples.length<3)midpoint.examples.push({after:i,offset:d,point:q,hit});
     }
   }
 }
 return {id:g.id,from:g.from,to:g.to,width:g.width,kind:g.kind??'travel',...pathReceipt(g),samples,missing,offLevel,maxError,spans,observedOwners:[...observedOwners],failures,midpoint};
}
function environmentalScreen(candidate,packed){
 const water=completeWaterway(candidate.water,packed),rail=packed?candidate.rail.packed.rows:candidate.rail.source.rows,
   trails=candidate.water.paths.map(p=>bikeRibbon(packed?p.packed:p.raw,candidate.bikeWidth));
 return candidate.roads.map(r=>{const rows=packed?physicalRows(r.object):r.rows;return {id:r.id,water:portRibbonOverlap(rows,water,Infinity).area,
   rail:portRibbonClearance(rows,rail,{aOverB:6.8,bOverA:5.713}),trails:trails.map(t=>portRibbonOverlap(rows,t,4-1e-6))};});
}
export function auditSweetwaterOwnership(candidate,swap){
 const raw=overlapScreen(candidate.roads,candidate.retainedRoads),
   packedRoads=candidate.roads.map(r=>({id:r.id,rows:physicalRows(r.object)})),boxes=packedRoads.map(r=>bounds(r.rows)),
   near=o=>{const [x,,z]=o.position,half=Math.hypot(o.size[0],o.size[2])/2;return boxes.some(b=>intersects(b,[x-half,z-half,x+half,z+half]));},
   packed=overlapScreen(packedRoads,[...swap.retained,...swap.replacement].filter(near).map(object=>({id:object.id,rows:physicalRows(object)})));
 const index=buildSweetwaterSurfaceIndex(swap.roadObjects),guides=candidate.guides.map(g=>guideContact(g,index));
 const from=new Set(guides.map(g=>g.from)),to=new Set(guides.map(g=>g.to)),graphBoundaries={roots:[...from].filter(n=>!to.has(n)),sinks:[...to].filter(n=>!from.has(n))};
 unique(guides,'directed guide');
 const midpoints=guides.reduce((s,g)=>({samples:s.samples+g.midpoint.samples,missing:s.missing+g.midpoint.missing,offLevel:s.offLevel+g.midpoint.offLevel,maxError:Math.max(s.maxError,g.midpoint.maxError)}),{samples:0,missing:0,offLevel:0,maxError:0});
 const totals=guides.reduce((s,g)=>({samples:s.samples+g.samples,missing:s.missing+g.missing,offLevel:s.offLevel+g.offLevel,maxError:Math.max(s.maxError,g.maxError)}),{samples:0,missing:0,offLevel:0,maxError:0});
 return {activation:false,sourceRoads:candidate.dispositions.length,roads:candidate.roads.map(r=>({id:r.id,roadId:r.roadId,group:r.group,rows:r.rows.length,packed:r.packed.length,triangles:validateTerrain(r.object.terrain),spans:r.spans})),
   geometry:{raw,packed,existingSignal:candidate.existingSignal,environment:{raw:environmentalScreen(candidate,false),packed:environmentalScreen(candidate,true)}},dispositions:candidate.dispositions,swap:{removed:swap.removed,cuts:swap.cuts,mismatches:swap.mismatches,baseline:swap.baseline,legacyReview:swap.legacyReview,budget:swap.budget},
   contact:{guides:guides.length,...totals,midpoints,midpointFailures:guides.filter(g=>g.midpoint.missing||g.midpoint.offLevel).map(g=>g.id),unbound:guides.filter(g=>g.missing||g.offLevel).map(g=>g.id),belowRadius:guides.filter(g=>g.minRadius!==null&&g.minRadius<45).map(g=>({id:g.id,kind:g.kind,minRadius:g.minRadius})),owners:guides},
   candidateSurfaces:{pieces:candidate.objects.length,triangles:triangles(candidate.objects),
     river:{cut:candidate.water.nativeCut,terrain:candidate.water.objects.map(o=>o.id),trails:candidate.water.paths.map(p=>({side:p.suffix,objects:p.objects.map(o=>o.id),benches:p.benches.map(o=>o.id)}))},
     rail:{objects:candidate.rail.deck.map(o=>o.id),openRange:candidate.rail.source.openRange,openFillAllowed:candidate.rail.openSpan.fillAllowed}},
   graph:{...candidate.graph,boundaries:graphBoundaries},pending:candidate.pending};
}

// Derived from the same serialized road faces as the contact audit. This
// produces review-only navigation, never installed lane authority or replay.
export function compileSweetwaterGuideProfiles(candidate,swap){
 const index=buildSweetwaterSurfaceIndex(swap.roadObjects),profiles=candidate.guides.map(g=>{
   const raw=guideContact(g,index),contact=conformSweetwaterGuide(g,raw,index,{ownerRoadIds:swap.ownerRoadIds}),
     navigation=simplifySweetwaterGuide(contact),tracks=screenSweetwaterGuideTracks(contact,index,{navigation});
   return {id:g.id,from:g.from,to:g.to,kind:g.kind??'travel',width:g.width,sourceRadius:raw.minRadius,rawMidpoints:raw.midpoint,contact,navigation,tracks};
 });
 const blockers={
   physicalContact:profiles.filter(p=>p.contact.receipt.issues.length||p.tracks.missing||p.tracks.offLevel||p.tracks.edgeOpenGaps).map(p=>p.id),
   numericalSeams:profiles.filter(p=>p.contact.receipt.numericalSeams.length||p.tracks.edgeNumericalSeams).map(p=>p.id),
   navigation:profiles.filter(p=>p.navigation.receipt.issues.length).map(p=>p.id),
   navAboveEightPercent:profiles.filter(p=>p.navigation.receipt.overGrade).map(p=>p.id),
   physicalAboveEightPercent:profiles.filter(p=>p.contact.receipt.maxGrade>.08||p.tracks.maxEdgeGrade>.08).map(p=>p.id),
   sourceRadiusBelow45:profiles.filter(p=>p.sourceRadius!==null&&p.sourceRadius<45).map(p=>p.id)
 };
 return {activation:false,nativeReplayReady:false,baseline:swap.baseline,profiles,blockers,replay:planSweetwaterReplayCoverage(candidate.guides)};
}
