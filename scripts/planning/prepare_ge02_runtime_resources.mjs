// Inactive resource contract for GE02. Source-safe; no private meshes or runtime activation.
const unit="sd-plaza-bonita/GE02";
const specs=[
  {
    "id": "parentDoorManifest",
    "dir": "source",
    "file": "GE02-Door-Manifest.json",
    "sha256": "69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29",
    "bytes": 7837,
    "role": "provenance"
  },
  {
    "id": "staticCollision",
    "dir": "source",
    "file": "Mall-Static-Without-GE02-Leaf.bin",
    "sha256": "0d6efc874aa8b04611b8b62f86b7761c8b37fdc19fdafe17c8d2faf6128e98c6",
    "bytes": 15909100,
    "role": "whole-mall-static-replacement"
  },
  {
    "id": "leafCollision",
    "dir": "source",
    "file": "GE02-Hinged-Leaf-Collision.json",
    "sha256": "5239498b02b00d46431ec0015a31bd804d7712ade3879ee8e0c35f9efc4318d2",
    "bytes": 1420,
    "role": "one-kinematic-leaf"
  },
  {
    "id": "signedStatic",
    "dir": "signed",
    "file": "GE02-Static.v1.glb",
    "sha256": "a3ee28d8f350a37638ca6be6696f7adeb78b021250fcfb78f29e2d2f3ed43efc",
    "bytes": 1503916,
    "role": "unit-static-visual"
  },
  {
    "id": "signedLeaf",
    "dir": "signed",
    "file": "GE02-Hinged-Leaf.v1.glb",
    "sha256": "bf23c760e6cf6242c7baf1a70c5e4a8f84a0abe9463ad9979fbc1f92e9bcd02f",
    "bytes": 1438432,
    "role": "independent-leaf-visual"
  },
  {
    "id": "signedReceipt",
    "dir": "signed",
    "file": "receipt.json",
    "sha256": "96c674295db2d312923628dfc3d334207b3131a5358a9973d49f634bb4c06dba",
    "bytes": null,
    "role": "provenance"
  },
  {
    "id": "furnishings",
    "dir": "furnished",
    "file": "GE02-Original-Furnishings.glb",
    "sha256": "6abc8291ef7d726c440767c24fc2e067ce0b76db6e20e61ccc1e0b76a5be1a48",
    "bytes": 18804,
    "role": "shared-interior-visual"
  },
  {
    "id": "assemblyReceipt",
    "dir": "furnished",
    "file": "receipt.json",
    "sha256": "4495ec23257cbc329e6e41a2845e7df4293f8067d40f9b918ddc7e5a3155c17a",
    "bytes": null,
    "role": "provenance-and-eight-proposed-proxies"
  }
];
function buildManifest(observed, parent, assembly) {
  const require=(ok,msg)=>{if(!ok)throw Error(msg)};
  require(Array.isArray(observed)&&observed.length===specs.length,"resource count");
  const resources=specs.map(s=>{
    const matches=observed.filter(x=>x.id===s.id);
    require(matches.length===1,"missing or duplicate resource: "+s.id);
    const x=matches[0];
    require(x.sha256===s.sha256&&Number.isSafeInteger(x.bytes)&&x.bytes>0&&(s.bytes===null||s.bytes===x.bytes),"resource digest or size: "+s.id);
    return {...s,bytes:x.bytes};
  });
  require(parent.doorId===unit+"/entry-01"&&parent.candidateId==="shopping-mall-ge02-hinged-door-pilot-v1"&&parent.active===false&&parent.registered===false&&parent.originalSourcePreserved===true,"parent identity");
  require(parent.selectors?.registeredWallsRemovedTriangleIds?.length===24&&new Set(parent.selectors.registeredWallsRemovedTriangleIds).size===24,"static face transfer");
  require(parent.frame?.hinge?.length===3&&parent.frame.hinge.every(Number.isFinite)&&JSON.stringify(parent.frame.axis)==="[0,1,0]"&&parent.frame.closedAngleRadians===0&&parent.frame.openAngleRadians===-Math.PI/2,"hinge contract");
  require(assembly.unitId===unit&&assembly.floorId==="G"&&assembly.doorId===parent.doorId&&assembly.planBlob==="6547e1274defe6990f1e300e8dd26156b2a34063"&&assembly.activation===false&&assembly.nativeAccepted===false&&assembly.deployedRevision===null&&assembly.signedStorefrontVerifiedThisRun===true,"assembly identity");
  for(const s of specs.filter(s=>["parentDoorManifest","staticCollision","leafCollision"].includes(s.id)))require(assembly.parentDigests?.[s.file]===s.sha256,"assembly parent mismatch");
  for(const s of specs.filter(s=>["signedStatic","signedLeaf"].includes(s.id)))require(assembly.signedStorefrontRequired?.[s.file]===s.sha256,"assembly signed mismatch");
  const f=resources.find(s=>s.id==="furnishings");
  require(assembly.interior?.file===f.file&&assembly.interior.sha256===f.sha256&&assembly.interior.bytes===f.bytes,"assembly interior mismatch");
  const proxies=assembly.collisionProposals;
  const proxyIds=["fixture-01/plinth/proxy","fixture-01/case/proxy","fixture-01/worktop/proxy","fixture-02/proxy","fixture-03/pedestal/proxy","fixture-03/base/proxy","fixture-03/display-top/proxy","fixture-04/proxy"].map(s=>unit+"/"+s);
  require(Array.isArray(proxies)&&proxies.length===8&&new Set(proxies.map(p=>p.id)).size===8&&proxyIds.every(id=>proxies.some(p=>p.id===id)),"proxy identity");
  for(const p of proxies) require(Array.isArray(p.center)&&p.center.length===3&&p.center.every(Number.isFinite)&&Array.isArray(p.size)&&p.size.length===3&&p.size.every(v=>Number.isFinite(v)&&v>0),"proxy transform");
  require(assembly.metrics?.renderInstances===91&&assembly.metrics?.renderTriangles===1092&&assembly.metrics?.fixtureProxyBoxes===8&&assembly.metrics?.stockShelfCabinetInstances===44&&assembly.metrics?.lights===4,"assembly metrics");
  return {schemaVersion:1,candidateId:"shopping-mall-ge02-furnished-runtime-candidate-v1",mapId:"binational_practice",objectId:"south-bay-plaza-bonita-mall",sourceAssetId:"shopping-mall-galleria",unitId:unit,floorId:"G",doorId:parent.doorId,sourceCoordinateSystem:"original mall Y-up metres",planGitBlob:assembly.planBlob,resources,
    residency:{visuals:["signedStatic","signedLeaf","furnishings"],collision:["staticCollision","leafCollision"],proxyDefinitionResource:"assemblyReceipt",proxyIds,wholeMallStaticReplacement:true,staticReplacementRequiresAtomicHandoff:true,removeOldStaticLeafFaces:24,leafTransformOwnership:"per placed door, server authoritative",sharedVisuals:"immutable resource bytes, distinct placement transforms",reviewCompositeAllowedForRuntime:false},
    costs:{visualFileBytes:resources.filter(s=>["signedStatic","signedLeaf","furnishings"].includes(s.id)).reduce((n,s)=>n+s.bytes,0),collisionFileBytes:resources.filter(s=>["staticCollision","leafCollision"].includes(s.id)).reduce((n,s)=>n+s.bytes,0),fixtureRenderTriangles:1092,proposedProxyBoxes:8,nativeBodies:null,nativeColliders:null,nativeFrameMs:null,nativeTickMs:null,nativeMemoryBytes:null},
    admission:{active:false,registered:false,nativeAccepted:false,worldRevision:null,roomRevision:null,placementRevision:null,nativeRevision:null,deployedRevision:null,required:["exact candidate manifest digest and resource bytes","effective authenticated room and placement revisions","atomic native static replacement and moving leaf admission","native fixture proxy cooking and route tests","server-owned union residency and retirement","two clients and reconnect","explicit private activation approval"]},limitations:["Whole-mall collision file is not a room-sized payload. Do not load a duplicate copy per unit or count file bytes as live native memory.","Decorative stock and light meshes only; no commerce or actual illumination.","This manifest is preparation evidence, not permission to activate or a production loader."]};
}
function selfTest(){
  const observed=specs.map(s=>({id:s.id,sha256:s.sha256,bytes:s.bytes??100}));
  const parent={doorId:unit+"/entry-01",candidateId:"shopping-mall-ge02-hinged-door-pilot-v1",active:false,registered:false,originalSourcePreserved:true,selectors:{registeredWallsRemovedTriangleIds:Array.from({length:24},(_,i)=>i+11502)},frame:{hinge:[8.09,0,47.157],axis:[0,1,0],closedAngleRadians:0,openAngleRadians:-Math.PI/2}};
  const assembly={unitId:unit,floorId:"G",doorId:parent.doorId,planBlob:"6547e1274defe6990f1e300e8dd26156b2a34063",activation:false,nativeAccepted:false,deployedRevision:null,signedStorefrontVerifiedThisRun:true,parentDigests:Object.fromEntries(specs.slice(0,3).map(s=>[s.file,s.sha256])),signedStorefrontRequired:Object.fromEntries(specs.slice(3,5).map(s=>[s.file,s.sha256])),interior:{file:specs[6].file,sha256:specs[6].sha256,bytes:18804},collisionProposals:["fixture-01/plinth/proxy","fixture-01/case/proxy","fixture-01/worktop/proxy","fixture-02/proxy","fixture-03/pedestal/proxy","fixture-03/base/proxy","fixture-03/display-top/proxy","fixture-04/proxy"].map(s=>({id:unit+"/"+s,center:[1,2,3],size:[1,1,1]})),metrics:{renderInstances:91,renderTriangles:1092,fixtureProxyBoxes:8,stockShelfCabinetInstances:44,lights:4}};
  const good=buildManifest(observed,parent,assembly), controls=[];
  if(JSON.stringify(good)!==JSON.stringify(buildManifest([...observed].reverse(),parent,assembly)))throw Error("order dependence");
  if(good.admission.active!==false||good.admission.nativeAccepted!==false||good.residency.reviewCompositeAllowedForRuntime!==false||good.costs.visualFileBytes!==2961152||good.costs.collisionFileBytes!==15910520)throw Error("manifest accounting");
  for(const [name,mutate] of [
    ["stale signed mesh",(o,p,a)=>o[3].sha256="0".repeat(64)],
    ["old leaf",(o,p,a)=>o[4].sha256="8dc4e9b90d424b23a091c0aeb0b49b4c059a5ccd488cda8966e1786adb4f2c26"],
    ["review composite",(o,p,a)=>o[3].sha256="eea1474ff79b53dc85d93433cb7d11ca627342ca63ad0b464617d50951f825e6"],
    ["wrong size",(o,p,a)=>o[6].bytes++],
    ["duplicate resource",(o,p,a)=>o[7]=o[6]],
    ["missing resource",(o,p,a)=>o.pop()],
    ["parent activated",(o,p,a)=>p.active=true],
    ["wrong hinge",(o,p,a)=>p.frame.axis=[1,0,0]],
    ["missing static face transfer",(o,p,a)=>p.selectors.registeredWallsRemovedTriangleIds.pop()],
    ["wrong floor",(o,p,a)=>a.floorId="U"],
    ["stale parent digest",(o,p,a)=>a.parentDigests[specs[1].file]="0"],
    ["wrong signed binding",(o,p,a)=>a.signedStorefrontRequired[specs[3].file]="0"],
    ["unverified assembly",(o,p,a)=>a.signedStorefrontVerifiedThisRun=false],
    ["wrong interior",(o,p,a)=>a.interior.bytes++],
    ["duplicate proxy",(o,p,a)=>a.collisionProposals[7]=a.collisionProposals[0]],
    ["invalid proxy size",(o,p,a)=>a.collisionProposals[0].size[0]=0],
    ["premature activation",(o,p,a)=>a.activation=true],
    ["wrong triangle count",(o,p,a)=>a.metrics.renderTriangles++]
  ]){
    const [o,p,a]=JSON.parse(JSON.stringify([observed,parent,assembly]));mutate(o,p,a);let rejected=false;try{buildManifest(o,p,a)}catch{rejected=true}if(!rejected)throw Error("accepted "+name);controls.push(name);
  }
  return {evidence:"synthetic descriptor contract only; no private asset byte verification or native activation",deterministic:true,controls,visualFileBytes:good.costs.visualFileBytes,collisionFileBytes:good.costs.collisionFileBytes};
}

// CLI verifies bytes locally; never publish private inputs or the generated manifest.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const sha=raw=>createHash('sha256').update(raw).digest('hex');
if(process.argv[2]==='--self-test') console.log(JSON.stringify(selfTest(),null,2));
else {
 const [source,signed,furnished,output,...extra]=process.argv.slice(2);
 if(!source||!signed||!furnished||!output||extra.length)throw Error('Usage: node prepare_ge02_runtime_resources.mjs EXTRACTED_SOURCE SIGNED_DIR FURNISHED_DIR NEW_PRIVATE_MANIFEST');
 const dirs={source:join(source,'output'),signed,furnished};
 const bytesById=new Map();
 const observed=specs.map(s=>{const raw=readFileSync(join(dirs[s.dir],s.file));const digest=sha(raw);if(digest!==s.sha256)throw Error('resource digest: '+s.id);bytesById.set(s.id,raw);return {id:s.id,sha256:digest,bytes:raw.length};});
 const manifest=buildManifest(observed,JSON.parse(bytesById.get('parentDoorManifest')),JSON.parse(bytesById.get('assemblyReceipt')));
 const raw=JSON.stringify(manifest,null,2)+'\n';
 writeFileSync(output,raw,{flag:'wx'});
 console.log(JSON.stringify({manifestSha256:sha(raw),evidence:'exact private input bytes verified offline only',nativeAccepted:false}));
}
