// Read-only exact footprint contact and conservative legacy cell partition.
// Main / #638 snapshots remain separate from the held replacement source.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {buildSweetwaterOwnership,planSweetwaterRoadSwap} from '../frontend/src/worldBuilder/generation/sweetwaterOwnership.mjs';
import {auditSweetwaterEarthwork} from '../frontend/src/worldBuilder/generation/sweetwaterEarthworkReview.mjs';
import {buildSweetwaterSurfaceIndex} from '../frontend/src/worldBuilder/generation/sweetwaterGuideSurface.mjs';
import {sweetwaterGroundOwners,physicalRibbonRows,auditVerticalRoad} from '../frontend/src/worldBuilder/generation/sweetwaterVerticalSupport.mjs';
const root=new URL('../',import.meta.url);
const arg=k=>{const i=process.argv.indexOf(k);return i<0?undefined:process.argv[i+1];};
const load=p=>{const b=readFileSync(p);return {value:JSON.parse(b),sha256:createHash('sha256').update(b).digest('hex')};};
const layoutSource=load(new URL('avenlab-server/src/assets/blocks/binational_practice_colliders.json',root));
const catalogSource=load(new URL('frontend/src/worldBuilder/roads/southBayRoadSections.json',root));
const layout=layoutSource.value.authored_layout,catalog=catalogSource.value;
if(layout.map_id!=='binational_practice')throw Error('Wrong held map');
const candidate=buildSweetwaterOwnership(),swap=planSweetwaterRoadSwap(candidate,layout,catalog);
// Known whole-replacement catalog mismatches stay blocking; protect their old
// footprints as well. A trial is not authority to remove an old source owner.
const mismatchedRoads=new Set(swap.mismatches.map(m=>m.roadId));
const uncertainIds=new Set(Object.entries(catalog.sections).filter(([,s])=>mismatchedRoads.has(s.roadId)).map(([id])=>id));
const legacyGround=sweetwaterGroundOwners(layout);
const candidatePaths=candidate.water.paths.flatMap(p=>p.objects);
const candidateGround=candidate.water.objects.filter(o=>!candidatePaths.includes(o));
const protectedObjects=[...swap.retained,...swap.replacement,...candidate.rail.deck,...candidatePaths,
  ...layout.objects.filter(o=>(uncertainIds.has(o.id)||/^south-bay-(?:coast-(?:bike-|cycle-)|river-trolley-|coast-rail-bench-)/.test(o.id))&&o.terrain)];
const before=auditSweetwaterEarthwork(candidate.roads,legacyGround,protectedObjects);
const after=auditSweetwaterEarthwork(candidate.roads,before.partition,protectedObjects,undefined,{trial:false});
const water=auditSweetwaterEarthwork(candidate.roads,candidateGround,protectedObjects,undefined,{trial:false});
// Enforce preservation only, not an arbitrary obstruction target. A future
// geometric change must not silently introduce fill into the fitted waterway.
const a=before.result,b=after.result;
if(a.activation||b.activation||a.trial.applied||b.summary.bridgeObstructionArea>a.summary.bridgeObstructionArea+1e-6||
   Math.abs(a.summary.groundProximityArea-b.summary.groundProximityArea)>1e-6||
   a.cells.some(c=>c.eligible&&c.protectors.length)||
   water.result.summary.bleedArea>1e-6||water.result.summary.bridgeObstructionArea>1e-6)
 throw Error('Held earthwork preservation/clearance regression');

// Recheck the earlier centre/both-edges metric after the isolated cut. The
// new bank is reported independently and is not yet an installed land owner.
function longitudinal(ground){
 const index=buildSweetwaterSurfaceIndex(ground);
 const pieces=candidate.roads.map(r=>{
   const v=auditVerticalRoad(r.object,index,{spans:r.spans,sourceStations:r.packed.map(p=>p[5])});
   return {id:r.id,total:v.total,contactLength:v.contactLength,measuredLengths:v.measuredLengths,bridgeObstruction:v.bridgeObstruction,obstructionOwners:v.obstructionOwners};
 });
 const sum=(k)=>pieces.reduce((n,p)=>n+p[k],0);
 return {pieces,total:sum('total'),groundContact:sum('contactLength'),bridgeObstruction:sum('bridgeObstruction'),
   bleed:pieces.reduce((n,p)=>n+(p.measuredLengths['terrain-bleed']??0),0)};
}
const partitionOut=arg('--partition');
if(partitionOut){
 const removedOwners=before.result.trial.removedCells.map(r=>r.owner);
 const objects=before.partition.filter(o=>removedOwners.some(id=>o.id.startsWith(id+'-held-cell-')));
 writeFileSync(partitionOut,JSON.stringify({activation:false,mapId:layout.map_id,sourceLayoutSha256:layoutSource.sha256,
   removedOwners,removedCells:before.result.trial.removedCells,objects},null,2)+'\n');
}
function old(name){
 const lp=arg('--'+name+'-layout'),cp=arg('--'+name+'-catalog'),rev=arg('--'+name+'-revision');
 if(!lp&&!cp&&!rev)return null;
 if(!lp||!cp||!rev)throw Error('Require both saved payloads and revision for '+name);
 const l=load(lp),c=load(cp),map=l.value.authored_layout??l.value;
 if(map.map_id!=='binational_practice')throw Error('Wrong '+name+' world');
 const objects=new Map(map.objects.map(o=>[o.id,o]));
 const routes=Object.entries(c.value.sections).filter(([,s])=>/^ramp-i5-sr54-1(?:-after-e-merge)?$/.test(s.roadId)).map(([id])=>{
   const object=objects.get(id),rows=physicalRibbonRows(object),end=rows.at(-1).station;
   return {id,object,packed:rows.map(r=>[0,0,0,0,0,r.station]),spans:[{kind:'unclassified',from:0,to:end}]};
 });
 return {mapId:map.map_id,revision:rev,layoutSha256:l.sha256,catalogSha256:c.sha256,objects:map.objects.length,
   report:auditSweetwaterEarthwork(routes,sweetwaterGroundOwners(map),[],undefined,{trial:false}).result};
}
const report={activation:false,structurallyVerified:false,runtimeVerified:false,mapId:layout.map_id,
 held:{revision:arg('--held-revision')??null,objects:layout.objects.length,layoutSha256:layoutSource.sha256,catalogSha256:catalogSource.sha256},
 candidate:{roadPieces:candidate.roads.length,protectedObjects:protectedObjects.length,blockingCatalogMismatches:swap.mismatches,legacyBefore:before.result,legacyAfterTrial:after.result,newWaterwayGround:water.result,longitudinalTrial:{before:longitudinal(legacyGround),after:longitudinal(before.partition)}},
 main:old('main'),shared:old('shared'),missing:['precise tapered dry-end grading and abutment foundations','remaining bridge-obstructing legacy cells and regional land cap ownership','full-world budget, native replay and same-revision game images','clearance and support through streaming/LOD transitions']};
const out=arg('--out');if(out)writeFileSync(out,JSON.stringify(report,null,2)+'\n');else console.log(JSON.stringify(report,null,2));
