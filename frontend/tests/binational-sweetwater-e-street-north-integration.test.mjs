import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {buildSweetwaterEStreetNorthIntegration} from '../src/worldBuilder/generation/sweetwaterEStreetNorthIntegration.mjs';
import {validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';

const native=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan(),original=JSON.stringify(native),originalPlan=JSON.stringify(plan);
const c=buildSweetwaterEStreetNorthIntegration(native,plan),w=3.65;
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const close=(a,b,e=1e-8)=>near(Math.hypot(...a.map((v,i)=>v-b[i])),0,e);
const at=(r,d)=>[r[0]+r[3]*d,r[1],r[2]+r[4]*d];
const ref=projectSweetwaterReferencePlan(plan),inner=ref.find(r=>r.id==='ramp-i5-sr54-3');

test('pack the exact three-stage E Street feeder and preserve straight I-5, river and short inner rail bridge boundaries',()=>{
 assert.equal(c.activation,false);assert.equal(JSON.stringify(native),original);assert.equal(JSON.stringify(plan),originalPlan);
 assert.equal(c.feeder.length,3);assert.deepEqual(c.coreParts.map(p=>[p.structure,Math.round(p.rows[0][5]),Math.round(p.rows.at(-1)[5])]),[
   ['embankment-candidate',380,446],['bridge',446,578],['embankment-candidate',578,680],['embankment-candidate',680,885]]);
 c.feeder.forEach((p,i)=>assert.deepEqual(p.rows,c.source.rampRows[i]));
 const rows=c.coreParts.flatMap((p,i)=>p.rows.slice(i?1:0));
 rows.forEach((r,i)=>assert.deepEqual(r.slice(0,7),c.source.core.rows[380+i].slice(0,7)));
 assert.equal(rows.length,506);
 const kept=c.innerParts.flatMap((p,i)=>p.rows.slice(i?1:0));
 assert.deepEqual(kept.slice(0,-1),inner.rows.slice(c.west.localCut,-1));
 assert.deepEqual(c.innerParts.map(p=>p.structure),['embankment','bridge','embankment']);
 close(kept.at(-1).slice(0,3),inner.rows.at(-1).slice(0,3));
 assert.ok(Math.max(...Object.values(c.receipt.mouthCorrection))<.0004);
 assert.ok(Object.values(c.edgeSeams).every(g=>g<1e-8));
 for(const p of c.parts){assert.equal(p.pavement.object.solid,true);assert.equal(p.pavement.object.terrain.traffic,'one-way');assert.ok(p.pavement.maxPlanError<=.035&&p.pavement.maxSurfaceError<=.01);}
});

test('raw and compacted E Street arch clears the actual composed decks, northern adapter, retained streets, rail and both low trails',()=>{
 for(const screen of [c.raw,c.fitted]){
   assert.deepEqual(screen.protectedHits,[]);assert.deepEqual(screen.partHits,[]);
   assert.ok(screen.candidateHits.every(h=>h.conflictArea===0&&h.minGap>6.4));
   assert.equal(screen.railHits.length,1);assert.equal(screen.railHits[0].part,c.innerParts[1].id);
   assert.ok(screen.railHits[0].area>137&&screen.railHits[0].conflictArea===0&&screen.railHits[0].minSigned>7.6);
   assert.ok(screen.corridors.every(r=>!r.fillAllowed&&r.trails.every(t=>t.conflictArea===0)));
   const open=screen.corridors.find(r=>r.part===c.feeder[1].id),river=screen.corridors.find(r=>r.part===c.coreParts[1].id);
   assert.ok(open.waterArea>514&&open.trails.every(t=>t.area>47&&t.minGap>11));
   assert.ok(river.waterArea>1644&&river.trails.every(t=>t.area>152&&t.minGap>=4-1e-9));
   assert.ok(screen.corridors.filter(r=>r!==open&&r!==river).every(r=>r.waterArea===0&&r.trails.every(t=>t.area===0)));
   assert.ok(screen.legacyHits.reduce((sum,h)=>sum+h.conflictArea,0)>11000,'installed legacy surfaces are not counted as removed');
 }
 for(const k of Object.values(c.crossings)){
   assert.ok(k.overLower.area>90&&k.overLower.minSigned>6.4&&k.overLower.conflictArea===0);
   assert.ok(k.underHigh.area>92&&k.underHigh.maxSigned< -6.9&&k.underHigh.conflictArea===0);
 }
 assert.ok(c.feeder.every(p=>p.structure==='bridge-reservation'&&!p.fillAllowed));
});

test('full-width packed lanes and adjacent transitions have owned surface probes; retained tight native bend has no fabricated lane changes',()=>{
 assert.ok(c.receipt.triangles<550);assert.equal(c.receipt.triangles,c.parts.reduce((n,p)=>n+validateTerrain(p.pavement.object.terrain),0));
 assert.ok(c.receipt.contacts.reduce((n,r)=>n+r.probes,0)>23000);
 for(const r of c.receipt.contacts){
   assert.equal(r.missing,0,r.id);assert.ok(r.maxHeightError<.01&&r.maxGrade<=.08,r.id);
   if(r.id.startsWith('swr-nb-native-0-'))assert.ok(r.minRadius>24&&r.minRadius<36,r.id);
   else assert.ok(r.minRadius===null||r.minRadius>50,r.id);
 }
 assert.ok(c.guides.filter(g=>g.id.startsWith('swr-nb-native-0-')).every(g=>g.kind==='travel'));
 for(const g of c.guides){near(g.width,w);if(g.kind==='lane-change'||g.kind==='taper')near(Math.abs(g.points[0].offset-g.points.at(-1).offset),w);}
 for(const e of c.edgeGuides){const p=c.parts.find(p=>p.id===e.part);e.points.forEach((v,i)=>close(v,at(p.pavement.rows[i],e.side<0?-p.pavement.rows[i][6]:p.pavement.rows[i][7])));}
});

test('E Street, each southern NB lane, H Street entry, and each west inner lane reach all four actual northern native through lanes',()=>{
 const G=new Map(),nodes=new Map(),ids=new Set();
 for(const g of c.allGuides){assert.ok(!ids.has(g.id),g.id);ids.add(g.id);
   for(const [id,p] of [[g.from,g.points[0].point],[g.to,g.points.at(-1).point]]){
     if(nodes.has(id))close(nodes.get(id),p,id.startsWith('ramp-i5-sr54-2:lane-')?.00002:1e-8);else nodes.set(id,p);
   }
   if(!G.has(g.from))G.set(g.from,[]);G.get(g.from).push(g.to);
 }
 const reach=start=>{const seen=new Set([start]),q=[start];while(q.length)for(const d of G.get(q.shift())??[])if(!seen.has(d)){seen.add(d);q.push(d);}return seen;};
 const starts=['e-street-north-approach:lane-0@1','ramp-h-i5-on-n:lane-0@1',...Array.from({length:4},(_,i)=>`i5-north-2:lane-${i}@37`),...c.west.guides.map(g=>g.from)];
 for(const start of starts){const seen=reach(start);
   for(let i=0;i<4;i++)assert.ok(seen.has(`${c.north.receipt.nativeRoadId}:lane-${i}@${c.nativeEnd}`),start+' lane '+i);
   assert.ok(![...seen].some(n=>n.startsWith('i5-south-core:')||n.startsWith('i5-south-4:')),start+' false opposing movement');
   if(!start.startsWith('sr54-west-6:'))assert.ok(seen.has('ramp-i805-sr54-6:lane-0@39'),start+' eastbound ramp');
 }
 assert.ok(!c.allGuides.some(g=>g.id==='e-street-to-i5-north-retained-lane-0'));
 assert.equal(c.allGuides.filter(g=>g.to==='i5-north-core:lane-4@680').length,1);
 const previous=c.braid.allGuides.filter(g=>g.id!=='e-street-to-i5-north-retained-lane-0');
 assert.deepEqual(c.allGuides.slice(0,previous.length),previous);
});

test('terminal western destinations come from directed lane choices; E Street entry is a merge, not a yellow freeway exit',()=>{
 const f=c.signage.westFork;assert.equal(f.from,'sr54-west-6');assert.equal(f.nativeRow,5);near(f.station,native.find(r=>r.id===f.from).rows[f.nativeRow][5]);
 assert.deepEqual(f.lanes.map(l=>l.branches.map(b=>b.direction)),[['S'],['S'],['N'],['N']]);
 assert.deepEqual(f.choices,['I-5 S','I-5 N']);assert.equal(f.exitOnly,false);
 assert.deepEqual(c.signage.eStreetNorthMerge,{separateExit:false,exitOnly:false});
 assert.equal(c.activation,false);assert.deepEqual(c.missingMovements.map(m=>m.roadId),['ramp-i805-sr54-4']);
});
