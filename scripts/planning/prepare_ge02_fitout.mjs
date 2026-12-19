#!/usr/bin/env node
// Source-only inactive GE02 fit-out candidate. No installation, private mesh
// copying, map mutation or native acceptance. Inputs are exact Git blob bytes.
// Usage: node scripts/planning/prepare_ge02_fitout.mjs retail-layouts.json source-audit.json loft-interior-13.json > candidate.json
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const expectedGitBlobs = ["6547e1274defe6990f1e300e8dd26156b2a34063","6d3832794e312e785cb7eed7e5f62bfbb0580328","61ddd5c66177a9f64259bf4e42dc5c93d93a9f69"];
// This measured correction is local to GE02's four exact frozen fixture
// envelopes, not a change to the public walking datum or other shop floors.
// Prior offline envelope receipt was conditional; exact private replay remains
// required for v2, and native admission remains explicitly false.
const seatingEvidence = Object.freeze({
  offsetMetres: 0.012,
  planBlob: expectedGitBlobs[0],
  mapSha256: "afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9",
  originalCollisionSha256: "508ceaed04251bd3718e7205018cfcd63c0924073d3bbb13b91a791b5c195202",
  sourceUnitSha256: "c4eb114474d5a47c7e28e75adb3040824954fa27ec071f47291fe64bddb71437",
  doorManifestSha256: "69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29",
  candidateStaticSha256: "0d6efc874aa8b04611b8b62f86b7761c8b37fdc19fdafe17c8d2faf6128e98c6",
  candidateLeafSha256: "5239498b02b00d46431ec0015a31bd804d7712ade3879ee8e0c35f9efc4318d2",
  previousLocalReceiptSha256: "66305a761bf30e2d7c1f6e1f2a97a2487862dbe844e763ad4cf5879b983fe6af",
  previousRecipeBlobExact: false,
  nativeAccepted: false
});
function prepareGe02Fitout(plan,audit,catalog) {
  const fail=(ok,msg)=>{if(!ok)throw Error(msg)};
  const eps=2e-6, near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<eps;
  const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const vector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
  const overlap=(a,b)=>Math.min(a[2],b[2])-Math.max(a[0],b[0])>eps&&Math.min(a[3],b[3])-Math.max(a[1],b[1])>eps;
  const contains=(a,b)=>b[0]>=a[0]-eps&&b[1]>=a[1]-eps&&b[2]<=a[2]+eps&&b[3]<=a[3]+eps;
  const bound="sd-plaza-bonita/GE02";
  fail(plan.centerId==="sd-plaza-bonita"&&eq(plan.binding,audit.binding),"plan/audit binding");
  fail(plan.binding.mapId==="binational_practice"&&plan.binding.objectId==="south-bay-plaza-bonita-mall"&&plan.binding.nativeRevision===null&&plan.binding.deployedRevision===null,"world identity or improper acceptance");
  fail(plan.units.length===46&&new Set(plan.units.map(x=>x.unit)).size===46&&plan.units.filter(x=>x.preserveExisting).length===20&&eq(plan.units.filter(x=>x.rotating).map(x=>x.unit),["GW07"]),"frozen tenant program");
  const unit=plan.units.find(x=>x.unit==="GE02");
  fail(unit&&unit.id===bound&&!unit.rotating&&!unit.preserveExisting&&unit.floorId==="G"&&unit.nativeAccepted===false,"fixed GE02 identity");
  fail(unit.entry.id===bound+"/entry-01"&&unit.entry.pilot.manifestSha256==="69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29"&&unit.entry.nativeAccepted===false,"door binding");
  fail(plan.binding.mapSha256===seatingEvidence.mapSha256&&plan.binding.collisionSha256===seatingEvidence.originalCollisionSha256&&unit.sourceSha256===seatingEvidence.sourceUnitSha256&&unit.entry.pilot.manifestSha256===seatingEvidence.doorManifestSha256&&unit.y===0,"fixture seating source binding changed; remeasure");
  const placement=audit.placement.object, scale=audit.placement.sourceToWorldScale;
  fail(placement.id===plan.binding.objectId&&placement.model.asset===plan.binding.sourceAssetId&&placement.model.source_sha256===plan.binding.sourceShellSha256,"placement identity");
  fail(vector(placement.position,3)&&vector(scale,3)&&scale.every(x=>near(x,1))&&Number.isFinite(placement.yaw),"non-unit transform needs remeasurement");
  const angle=placement.yaw*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const world=([x,y,z])=>[placement.position[0]+scale[0]*x*c+scale[2]*z*s,placement.position[1]+scale[1]*y,placement.position[2]-scale[0]*x*s+scale[2]*z*c];
  const resources=new Map(catalog.assets.map(x=>[x.id,x]));
  fail(resources.size===catalog.assets.length,"duplicate asset identity");
  const fixtures=unit.fixtures, ids=fixtures.map(x=>x.id);
  fail(fixtures.length===4&&new Set(ids).size===4&&ids.every((id,i)=>id===bound+"/fixture-0"+(i+1)),"fixture identity");
  fail(vector(unit.outline,4)&&unit.reservedCustomerRoutes.every(r=>vector(r,4)&&contains(unit.outline,r)),"route envelope");
  // Each authored box is an original geometric component, in metres relative
  // to the fixture's floor-centred origin. Render-only stock stays inside the
  // solid envelope. The candidate is not an installed layout document.
  const box=(role,center,size,color,solid)=>({shape:"box",role,center,size,color,solid});
  const checkout=()=>[
    box("plinth",[0,.07,0],[2.15,.14,.70],"#3b4b50",true),
    box("case",[0,.46,0],[2.08,.78,.65],"#d8c5a7",true),
    box("worktop",[0,.89,0],[2.2,.08,.75],"#3b4b50",true),
    box("terminal",[-.70,.99,-.10],[.28,.12,.22],"#24343e",false),
    box("receipt-tray",[.65,.965,-.12],[.38,.07,.26],"#d8e5e6",false),
    box("paper-stack",[.65,1.025,-.12],[.28,.05,.19],"#f8f4e9",false)
  ];
  const display=()=>[
    box("pedestal",[0,.065,0],[1.6,.13,.76],"#45545a",true),
    box("base",[0,.35,0],[1.64,.44,.78],"#d8c5a7",true),
    box("display-top",[0,.61,0],[1.8,.08,.9],"#e1dbc9",true),
    ...[-.60,-.20,.20,.60].map((x,i)=>box("art-pad-"+i,[x,.685,-.12],[.31,.07,.46],["#c7d6e8","#f4dcb2","#b6d8cd","#e3b8b5"][i],false)),
    ...[-.60,-.20,.20,.60].map((x,i)=>box("marker-pack-"+i,[x,.70,.29],[.25,.10,.14],["#354b70","#9d533c","#36634f","#8d5385"][i],false))
  ];
  const result=[];
  for (const [i,f] of fixtures.entries()) {
    fail(f.required&&vector(f.rect,4)&&f.rect[2]>f.rect[0]&&f.rect[3]>f.rect[1]&&f.baseY===unit.y&&f.height>0&&contains(unit.outline,f.rect),"invalid fixture envelope");
    fail(unit.reservedCustomerRoutes.every(r=>!overlap(r,f.rect)),"fixture intrudes reserved route");
    fail(fixtures.slice(0,i).every(g=>!overlap(f.rect,g.rect)),"fixture overlap");
    const center=[(f.rect[0]+f.rect[2])/2,f.baseY+seatingEvidence.offsetMetres,(f.rect[1]+f.rect[3])/2];
    const width=f.rect[2]-f.rect[0],depth=f.rect[3]-f.rect[1];
    const base={id:f.id,label:f.label,sourceFloor:"G",sourceEnvelope:f.rect,nominalBaseY:f.baseY,seatingOffsetMetres:seatingEvidence.offsetMetres,sourcePosition:center,worldPreviewPosition:world(center),active:false};
    if(f.resource.kind==="registered-private-resource"){
      const a=resources.get(f.resource.assetId), evidence=audit.fixtures.find(x=>x.id===f.resource.assetId);
      fail(a&&evidence&&a.collision_kind==="authored-proxy"&&eq(a.origin,[0,0,0])&&eq(a.bounds,evidence.bounds)&&eq(a.size,evidence.sizeMetres)&&eq(a.size,f.resource.sourceSizeMetres),"registered resource dimensions/pivot");
      fail(a.lods.find(l=>l.lod===0)?.sha256===f.resource.sourceSha256&&evidence.lod0.sha256===f.resource.sourceSha256&&evidence.catalogSha256===f.resource.catalogSha256,"registered resource revision");
      fail(eq(f.resource.scale,[1,1,1])&&f.resource.orientationDegrees===90,"registered resource transform");
      fail(near(width,a.size[2])&&near(depth,a.size[0])&&near(f.height,a.size[1])&&near(a.bounds.min[1],0)&&near(a.bounds.min[0]+a.bounds.max[0],0)&&near(a.bounds.min[2]+a.bounds.max[2],0),"resource envelope mismatch");
      fail(a.colliders.length===1&&a.colliders[0].role==="walls"&&a.colliders[0].vertices.length===8&&a.colliders[0].indices.length===12,"unexpected proxy geometry");
      const proxy=a.colliders[0];
      fail(proxy.vertices.every(v=>vector(v,3)&&v.every((n,k)=>n>=a.bounds.min[k]-eps&&n<=a.bounds.max[k]+eps))&&proxy.indices.every(t=>t.length===3&&t.every(n=>Number.isInteger(n)&&n>=0&&n<proxy.vertices.length)),"invalid proxy data");
      result.push({...base,kind:"registered-private-reference",assetId:a.id,sourceSha256:f.resource.sourceSha256,catalogSha256:f.resource.catalogSha256,sourceYawDegrees:90,worldPreviewYawDegrees:placement.yaw+90,scale:[1,1,1],proxyShapes:1,proxyTriangles:12,resourceSize:a.size});
    } else {
      fail(f.resource.kind==="original-authored-fixture-target"&&[0,2].includes(i),"unexpected authored fixture");
      fail(eq(f.resource.targetSizeMetres,[i===0?2.2:1.8,f.height,i===0?.75:.9]),"authored fixture size changed");
      const parts=i===0?checkout():display();
      for(const p of parts){
        fail(vector(p.center,3)&&vector(p.size,3)&&p.size.every(x=>x>0)&&/^#[0-9a-f]{6}$/i.test(p.color),"malformed original part");
        const lo=p.center.map((x,k)=>x-p.size[k]/2),hi=p.center.map((x,k)=>x+p.size[k]/2);
        fail(lo[0]>=-width/2-eps&&hi[0]<=width/2+eps&&lo[1]>=-eps&&hi[1]<=f.height+eps&&lo[2]>=-depth/2-eps&&hi[2]<=depth/2+eps,"part escapes frozen fixture envelope");
      }
      result.push({...base,kind:"original-authored-box-components",sourceYawDegrees:0,worldPreviewYawDegrees:placement.yaw,sourceSize:[width,f.height,depth],parts});
    }
  }
  const allParts=result.flatMap(x=>x.parts??[]), solid=allParts.filter(x=>x.solid).length;
  const authoredUnits=allParts.length+result.filter(x=>x.kind==="registered-private-reference").length;
  const budget=audit.budgets.global;
  fail(budget.authored_objects===2468&&budget.authored_budget_units===20468&&budget.existing_whole_layout_limits.budget_units===20480,"budget baseline changed; refresh");
  return {schemaVersion:1,candidateId:"shopping-mall-ge02-fixed-fitout-v2",centerId:plan.centerId,unitId:bound,doorId:unit.entry.id,sourceBinding:plan.binding,doorManifestSha256:unit.entry.pilot.manifestSha256,fixtureSeatingEvidence:seatingEvidence,coordinateFrame:"mall source local metres; worldPreview uses source placement only, not authenticated room",fixtures:result,lightingTarget:unit.lighting,remainingStockAndFinish:unit.stockAndFinish,metrics:{fixturePlacements:result.length,originalRenderParts:allParts.length,originalSolidParts:solid,registeredPrivateReferences:2,registeredProxyShapes:2,registeredProxyTriangles:24,estimatedAddedAuthoredUnits:authoredUnits,authoredHeadroom:budget.existing_whole_layout_limits.budget_units-budget.authored_budget_units,wholeLayoutAuthoredEstimate:budget.authored_budget_units+authoredUnits,wholeLayoutCapWouldBeExceeded:budget.authored_budget_units+authoredUnits>budget.existing_whole_layout_limits.budget_units,nativeBodies:null,nativeColliders:null,nativeMemoryBytes:null},activation:false,nativeAccepted:false,remainingGates:["Replay corrected v2 against exact private static/leaf bytes and validate actual fixture mesh support; native threshold traversal remains open","Native walking, reach, door sweep and all-room actor obstruction","Shelf/cabinet stock and real materials; fixed signage, matched hoarding replacement and functional lighting","Room/floor residency and shared resources; no cap increase","Authenticated effective saved room, multiplayer, reconnect, performance and exact staging delivery"]};
}
function runControls(plan,audit,catalog) {
  const clone=x=>JSON.parse(JSON.stringify(x));let passed=[];
  const positive=prepareGe02Fitout(plan,audit,catalog);
  if(JSON.stringify(positive)!==JSON.stringify(prepareGe02Fitout(plan,audit,catalog)))throw Error("nondeterministic output");passed.push("determinism");
  const rotated=clone(audit);rotated.placement.object.yaw=90;rotated.placement.object.position=[20,10,-30];const rr=prepareGe02Fitout(plan,rotated,catalog);
  for(let i=0;i<rr.fixtures.length;i++){let [x,y,z]=rr.fixtures[i].sourcePosition;const p=rr.fixtures[i].worldPreviewPosition;if(Math.abs(p[0]-(20+z))>2e-6||Math.abs(p[1]-(10+y))>2e-6||Math.abs(p[2]-(-30-x))>2e-6)throw Error("rotated placement transform");}passed.push("translated/rotated preview");
  const frozen=plan.units.find(x=>x.unit==="GE02");
  if(positive.fixtures.some((x,i)=>x.id!==frozen.fixtures[i].id||x.nominalBaseY!==frozen.fixtures[i].baseY||x.seatingOffsetMetres!==.012||Math.abs(x.sourcePosition[1]-frozen.fixtures[i].baseY-.012)>1e-12||Math.abs(x.worldPreviewPosition[1]-audit.placement.object.position[1]-.012)>2e-6))throw Error("seating offset or stable identity");
  if(positive.active||positive.activation||positive.nativeAccepted||positive.fixtureSeatingEvidence.nativeAccepted||positive.fixtures.some(x=>x.active))throw Error("unexpected activation");
  if(frozen.y!==0||frozen.entry.floorY!==0||frozen.fixtures.some(f=>f.baseY!==0))throw Error("nominal floor mutated");
  passed.push("all four exact fixture bases raised, floor and identities unchanged");
  passed.push("candidate and fixtures inactive");
  const mutations=[
    ["changed map binding",(p,a,c)=>{p.binding.mapSha256="wrong";a.binding.mapSha256="wrong"}],
    ["changed original collision binding",(p,a,c)=>{p.binding.collisionSha256="wrong";a.binding.collisionSha256="wrong"}],
    ["changed shop source",(p,a,c)=>p.units.find(x=>x.unit==="GE02").sourceSha256="wrong"],
    ["changed nominal floor",(p,a,c)=>p.units.find(x=>x.unit==="GE02").y=.012],
    ["changed door manifest",(p,a,c)=>p.units.find(x=>x.unit==="GE02").entry.pilot.manifestSha256="wrong"],
    ["duplicate fixture",(p,a,c)=>p.units.find(x=>x.unit==="GE02").fixtures[1].id=p.units.find(x=>x.unit==="GE02").fixtures[0].id],
    ["rotating GE02",(p,a,c)=>p.units.find(x=>x.unit==="GE02").rotating=true],
    ["changed resource hash",(p,a,c)=>c.assets.find(x=>x.id==="loft13-bookshelf").lods[0].sha256="wrong"],
    ["shifted registered pivot",(p,a,c)=>c.assets.find(x=>x.id==="loft13-cabinet").origin[0]=.5],
    ["route intrusion",(p,a,c)=>p.units.find(x=>x.unit==="GE02").reservedCustomerRoutes.push([10.8,40.5,13,41.25])],
    ["overlapping fixtures",(p,a,c)=>p.units.find(x=>x.unit==="GE02").fixtures[2].rect=[11,40.5,12.8,41.4]],
    ["changed source scale",(p,a,c)=>a.placement.sourceToWorldScale[1]=1.5],
    ["invalid proxy",(p,a,c)=>c.assets.find(x=>x.id==="loft13-bookshelf").colliders[0].indices[0][0]=99],
    ["changed budget",(p,a,c)=>a.budgets.global.authored_budget_units=20000],
    ["wrong room object",(p,a,c)=>a.placement.object.id="wrong"]
  ];
  for(const [name,mutate] of mutations){const p=clone(plan),a=clone(audit),c=clone(catalog);mutate(p,a,c);let rejected=false;try{prepareGe02Fitout(p,a,c)}catch{rejected=true}if(!rejected)throw Error("accepted mutation: "+name);passed.push(name)}
  return {passed:passed.length,controls:passed,candidate:positive};
}
const paths = process.argv.slice(2);
if(paths.length!==3) throw Error('Expected frozen retail plan, source audit and registered Loft catalog files');
const inputs = paths.map((p,i)=>{
  const bytes=readFileSync(p);
  const sha=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  if(sha!==expectedGitBlobs[i])throw Error('Input revision changed: '+p);
  return JSON.parse(bytes.toString('utf8'));
});
const receipt=runControls(...inputs);
console.log(JSON.stringify({inputGitBlobs:expectedGitBlobs,planRevision:"259587ee12d5c5143e1a085ac7acac5be58f6b39",catalogRevision:'f786ff72879b2acc134aae3755ae703cfd0e4f34',...receipt},null,2));
