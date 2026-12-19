// Inactive original GE02 stock alternatives. No private mesh bytes or live registration.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
function prepareStock(plan,audit) {
  const check=(ok,msg)=>{if(!ok)throw Error(msg)},eps=1e-8;
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b),finite=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
  const unitId="sd-plaza-bonita/GE02";
  check(equal(plan.binding,audit.binding)&&plan.binding.mapId==="binational_practice"&&plan.binding.objectId==="south-bay-plaza-bonita-mall"&&plan.binding.mapSha256==="afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9"&&plan.binding.collisionSha256==="508ceaed04251bd3718e7205018cfcd63c0924073d3bbb13b91a791b5c195202"&&plan.binding.nativeRevision===null&&plan.binding.deployedRevision===null,"source binding");
  check(plan.units.length===46&&new Set(plan.units.map(u=>u.unit)).size===46&&plan.units.filter(u=>u.preserveExisting).length===20&&equal(plan.units.filter(u=>u.rotating).map(u=>u.unit),["GW07"]),"tenant program");
  const unit=plan.units.find(u=>u.id===unitId);
  check(unit&&!unit.rotating&&!unit.preserveExisting&&unit.y===0&&unit.floorId==="G"&&unit.nativeAccepted===false&&unit.entry.id===unitId+"/entry-01"&&unit.entry.pilot.manifestSha256==="69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29"&&unit.entry.nativeAccepted===false,"unit/door binding");
  const budget=audit.budgets.global;
  check(budget.authored_objects===2468&&budget.authored_budget_units===20468&&budget.existing_whole_layout_limits.budget_units===20480,"authored budget changed");
  check(unit.fixtures.length===4&&unit.fixtures.every((f,i)=>f.id===unitId+"/fixture-0"+(i+1)&&f.required&&f.baseY===0&&finite(f.rect,4)&&f.height>0),"fixture identities");
  const overlap=(a,b)=>Math.min(a[2],b[2])-Math.max(a[0],b[0])>eps&&Math.min(a[3],b[3])-Math.max(a[1],b[1])>eps;
  const bounds=p=>[p.center.map((v,i)=>v-p.size[i]/2),p.center.map((v,i)=>v+p.size[i]/2)];
  const overlaps3=(a,b)=>{const [al,ah]=bounds(a),[bl,bh]=bounds(b);return al.every((v,i)=>Math.min(ah[i],bh[i])-Math.max(v,bl[i])>eps)};
  const stockTypes=[
    {id:"retail-stock-notebook-v1",size:[.23,.10,.19],color:"#c7d6e8",label:"Notebook stack"},
    {id:"retail-stock-paper-v1",size:[.25,.07,.20],color:"#f8f4e9",label:"Paper pack"},
    {id:"retail-stock-marker-v1",size:[.20,.15,.12],color:"#466777",label:"Marker box"},
    {id:"retail-stock-pencil-v1",size:[.18,.13,.14],color:"#d5a466",label:"Pencil set"}
  ];
  const placements=[];
  for(const spec of [
    {index:1,rect:[10.8,42.1,14.5391,42.64183],h:2.683768,donor:"loft13-bookshelf",tiers:[.18,.72,1.26,1.8],count:8,resource:"retail-open-stock-shelf-v1"},
    {index:3,rect:[13.4,43.5,15.92,43.96],h:1.01,donor:"loft13-cabinet",tiers:[.15,.57],count:6,resource:"retail-low-stock-cabinet-v1"}
  ]){
    const fixture=unit.fixtures[spec.index],r=fixture.rect;
    check(equal(r,spec.rect)&&fixture.height===spec.h&&fixture.resource.kind==="registered-private-resource"&&fixture.resource.assetId===spec.donor,"prior envelope/donor changed");
    check(finite(unit.outline,4)&&r[0]>=unit.outline[0]&&r[1]>=unit.outline[1]&&r[2]<=unit.outline[2]&&r[3]<=unit.outline[3]&&unit.reservedCustomerRoutes.every(q=>finite(q,4)&&!overlap(r,q))&&unit.fixtures.every((g,i)=>i===spec.index||!overlap(r,g.rect)),"envelope or reserved route conflict");
    const donor=audit.fixtures.find(f=>f.id===spec.donor);
    check(donor&&donor.lod0.sha256===fixture.resource.sourceSha256&&donor.catalogSha256===fixture.resource.catalogSha256,"donor provenance changed");
    const w=r[2]-r[0],d=r[3]-r[1],h=spec.h,t=.04;
    const panel=(id,center,size,color="#d8c5a7")=>({id,center,size,color,shape:"box"});
    const panels=[panel("left",[-w/2+t/2,h/2,0],[t,h,d]),panel("right",[w/2-t/2,h/2,0],[t,h,d]),panel("back",[0,h/2,-d/2+t/2],[w-2*t,h,t],"#3b4b50"),panel("cap",[0,h-t/2,t/2],[w-2*t,t,d-t])];
    const stock=[];
    for(const [row,y] of spec.tiers.entries()){
      const shelf=panel("tier-"+(row+1),[0,y-t/2,t/2],[w-2*t,t,d-t]);
      panels.push(shelf);
      for(let col=0;col<spec.count;col++){
        const type=stockTypes[(row+col)%stockTypes.length];
        stock.push({id:fixture.id+"/stock-"+(row+1)+"-"+(col+1),resourceId:type.id,supportId:shelf.id,center:[-w/2+t+(col+.5)*(w-2*t)/spec.count,y+type.size[1]/2,.035],size:type.size,solid:false});
      }
    }
    const all=[...panels,...stock];
    for(const part of all){
      check(finite(part.center,3)&&finite(part.size,3)&&part.size.every(v=>v>0),"invalid box");
      const [lo,hi]=bounds(part);check(lo[0]>=-w/2-eps&&hi[0]<=w/2+eps&&lo[1]>=-eps&&hi[1]<=h+eps&&lo[2]>=-d/2-eps&&hi[2]<=d/2+eps,"part escaped measured envelope");
    }
    check(new Set(all.map(q=>q.id)).size===all.length,"duplicate part ID");
    for(const item of stock){
      const shelf=panels.find(q=>q.id===item.supportId),[lo,hi]=bounds(item),[sl,sh]=bounds(shelf);
      check(Math.abs(lo[1]-sh[1])<eps&&lo[0]>=sl[0]-eps&&hi[0]<=sh[0]+eps&&lo[2]>=sl[2]-eps&&hi[2]<=sh[2]+eps,"floating or overhanging stock");
      check(panels.every(q=>!overlaps3(item,q))&&stock.every(q=>q===item||!overlaps3(item,q)),"stock overlap");
    }
    check(panels.every((q,i)=>panels.slice(0,i).every(v=>!overlaps3(q,v))),"panel overlap");
    placements.push({id:fixture.id,unitId,floorId:"G",resourceId:spec.resource,sourcePosition:[(r[0]+r[2])/2,.012,(r[1]+r[3])/2],sourceYawDegrees:0,sourceSize:[w,h,d],sourceEnvelope:r,customerFacingLocalAxis:"+Z",panels,stock,collisionProposal:{shape:"box",center:[0,h/2,0],size:[w,h,d],count:1},alternativeTo:{assetId:spec.donor,sourceSha256:fixture.resource.sourceSha256,catalogSha256:fixture.resource.catalogSha256,retainPriorPrivateReference:true},active:false});
  }
  const count=placements.reduce((n,p)=>n+p.panels.length+p.stock.length,0);
  const stockCount=placements.reduce((n,p)=>n+p.stock.length,0);
  return {schemaVersion:1,candidateId:"shopping-mall-ge02-original-stock-alternative-v1",sourceBinding:plan.binding,doorManifestSha256:unit.entry.pilot.manifestSha256,unitId,roomFloorKey:unitId+"/G",sourceSeatingOffsetMetres:.012,stockTypes,placements,metrics:{stockInstances:stockCount,stockDefinitions:stockTypes.length,originalPanelInstances:count-stockCount,renderBoxInstances:count,proposedProxyShapes:2,proposedProxyTriangles:24,expandedLegacyFitoutUnitsEstimate:17+count,expandedLegacyWholeLayoutEstimate:20468+17+count,legacyLimit:20480,lightingExcludedFromEstimate:true,nativeBodies:null,nativeColliders:null,nativeMemoryBytes:null},activation:false,nativeAccepted:false,limitations:["Original geometry sized to the previous measured envelopes; not a reconstruction of private Loft meshes.","Source supports and stock contacts are analytic; private shell envelope replay and native route, shelf access, rendering and room admission remain separate.","Only one of the prior private references or this original alternative may be selected for each stable fixture ID. No activation or catalog registration.","Stock is decorative; no sale, inventory, physics or pickup behavior is implemented."]};
}
function controls(plan,audit){
  const copy=x=>JSON.parse(JSON.stringify(x));const good=prepareStock(plan,audit);
  const passed=[];
  if(JSON.stringify(good)!==JSON.stringify(prepareStock(plan,audit)))throw Error("nondeterminism");
  passed.push("deterministic");
  if(good.metrics.stockInstances!==44||good.metrics.stockDefinitions!==4||good.placements.length!==2||good.placements.some(p=>p.active||p.sourcePosition[1]!==.012)||good.activation||good.nativeAccepted)throw Error("count, seating or inactive state");
  passed.push("44 supported stock instances and unchanged placement identities");
  for(const [name,mutate] of [
    ["changed room",(p,a)=>{p.binding.objectId="other";a.binding.objectId="other"}],
    ["changed door",(p)=>p.units.find(u=>u.unit==="GE02").entry.pilot.manifestSha256="other"],
    ["changed floor",(p)=>p.units.find(u=>u.unit==="GE02").y=.012],
    ["duplicate ID",(p)=>p.units.find(u=>u.unit==="GE02").fixtures[3].id=p.units.find(u=>u.unit==="GE02").fixtures[1].id],
    ["changed donor",(p)=>p.units.find(u=>u.unit==="GE02").fixtures[1].resource.sourceSha256="other"],
    ["changed envelope",(p)=>p.units.find(u=>u.unit==="GE02").fixtures[1].rect[0]+=1],
    ["route conflict",(p)=>p.units.find(u=>u.unit==="GE02").reservedCustomerRoutes.push([11,42.2,12,42.5])],
    ["budget changed",(p,a)=>a.budgets.global.authored_budget_units--],
    ["rotation policy",(p)=>p.units.find(u=>u.unit==="GE02").rotating=true]
  ]){
    const p=copy(plan),a=copy(audit);mutate(p,a);let rejected=false;try{prepareStock(p,a)}catch{rejected=true}if(!rejected)throw Error("accepted "+name);passed.push(name);
  }
  return {controlsPassed:passed,candidate:good};
}
const paths=process.argv.slice(2);
if(paths.length!==2)throw Error('Expected exact frozen retail-layouts.json and source-audit.json');
const expected=['6547e1274defe6990f1e300e8dd26156b2a34063','6d3832794e312e785cb7eed7e5f62bfbb0580328'];
const inputs=paths.map((path,i)=>{const bytes=readFileSync(path);const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');if(blob!==expected[i])throw Error('Input blob changed: '+path);return JSON.parse(bytes.toString('utf8'));});
console.log(JSON.stringify({inputGitBlobs:expected,...controls(...inputs)},null,2));
