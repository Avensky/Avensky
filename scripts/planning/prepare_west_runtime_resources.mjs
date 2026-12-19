// Offline west room/floor resource preflight. Private files remain outside Git; no activation.
const pins={
  "kit": "5f0308f4486f3c59fb2afb98fde95475f6646886b7a52fc40011a05c893505b0",
  "pair": "e2c3de46e56ac637d8d26b22975fce18547ece88b9cac2e2c105a43f54580414",
  "proxy": "f448f181bf75c9fdd31058343f78669f3abec0f5456e0adda001d64d723f6ae3",
  "route": "161cf8633b7a521e642f8ccec0b5a1439e30fb02b51a4b17d86eb0d13ef8eae4",
  "visual": "8dbda3d21e3950806d424394a765dd7c3cf199b09caf4cba69588b65a184c839",
  "collision": "adb84fea63d282f18ab936c17eb25c03858c960778f93664816bd0224c72c4ad"
};
function buildWestManifest(kit,pair,proxy,route,observed,pins) {
  const req=(v,m)=>{if(!v)throw Error(m)};
  const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
  const positive=x=>Number.isSafeInteger(x)&&x>0;
  const vec=x=>Array.isArray(x)&&x.length===3&&x.every(Number.isFinite);
  const same=(a,b)=>vec(a)&&vec(b)&&a.every((x,i)=>Math.abs(x-b[i])<=1e-8);
  const inactive=x=>x.active===false&&x.nativeAccepted===false&&x.deployedRevision===null;
  req([kit,pair,proxy,route].every(inactive),"inactive receipt required");
  req(pair.kitReceiptSha256===pins.kit&&pair.shellSha256===pins.collision,"pair source binding");
  req(Array.isArray(observed)&&observed.length===12,"observed resource count");
  const byId=new Map();
  for(const v of observed){req(!byId.has(v.id)&&hash(v.sha256)&&positive(v.bytes),"duplicate or invalid observed resource");byId.set(v.id,v)}
  const check=(id,digest,bytes)=>{const v=byId.get(id);req(v&&v.sha256===digest&&v.bytes===bytes,"resource mismatch: "+id);return {sha256:digest,bytes}};
  const shell={id:"mall-shell",visual:check("shell/visual",pins.visual,428587632),collision:check("shell/collision",pins.collision,8797228),placementOwner:"south-bay-plaza-bonita-mall",scope:"shared whole-mall candidate; do not instantiate per room"};
  const keys=Object.keys(pair.resources).sort();
  req(keys.length===5&&Object.keys(kit.resources).length===5,"unique fixture resource count");
  const resources={};
  const digests=new Set();
  for(const key of keys){
    req(/^[a-z][a-z0-9-]*$/.test(key),"invalid resource ID");
    const p=pair.resources[key],k=kit.resources[key];
    req(k&&p.visualSha256===k.sha256&&p.visualBytes===k.bytes&&p.boxes===k.solidBoxes.length&&positive(p.boxes),"pair provenance: "+key);
    const visual=check(key+"/visual",p.visualSha256,p.visualBytes),collision=check(key+"/collision",p.collisionSha256,p.collisionBytes);
    for(const d of [visual.sha256,collision.sha256]){req(!digests.has(d),"duplicate digest under different fixture key");digests.add(d)}
    resources[key]={visual,collision,solidBoxes:p.boxes};
  }
  req(kit.placements.length===11&&pair.placements.length===7&&pair.pendingPrivateResources.length===4&&proxy.placements.length===4&&route.routesPassed===11&&Object.keys(route.routes).length===11,"placement/route coverage");
  const ids=new Set(),used=new Set(),floors={G:{unit:"GW03",floorY:0.012,placements:[],dependencies:[]},U:{unit:"UW03",floorY:5.512,placements:[],dependencies:[]}};
  for(const k of [...kit.placements].sort((a,b)=>a.id.localeCompare(b.id))){
    req(typeof k.id==="string"&&k.id.length>0&&!ids.has(k.id),"duplicate placement");ids.add(k.id);
    const floor=k.unit==="GW03"?"G":k.unit==="UW03"?"U":null;
    req(floor&&Math.abs(k.floorY-floors[floor].floorY)<1e-8&&vec(k.sourceLocalMin)&&Math.abs(k.sourceLocalMin[1]-k.floorY)<1e-8&&vec(k.size)&&k.size.every(x=>x>0),"floor/placement binding");
    const r=route.routes[k.id];
    req(r&&r.unit===k.unit&&r.pass===true&&Number.isFinite(r.targetDistanceM)&&r.targetDistanceM>=0&&r.targetDistanceM<=1&&r.legs.length===3&&r.legs.every(l=>l.pass===true&&l.staticHits===0&&Array.isArray(l.fixtureHits)&&!l.fixtureHits.length&&Number.isFinite(l.uncoveredProjectedFloorM2)&&l.uncoveredProjectedFloorM2>=0&&l.uncoveredProjectedFloorM2<=1e-8),"route receipt: "+k.id);
    const base={id:k.id,unit:k.unit,floorId:floor,ownerId:"south-bay-plaza-bonita-mall",sourceLocalMin:k.sourceLocalMin,size:k.size};
    if(k.kind==="original-authored-fixture-target"){
      const matches=pair.placements.filter(p=>p.id===k.id);
      req(matches.length===1,"missing/duplicate original placement");
      const p=matches[0],res=resources[k.resourceId];
      req(res&&p.unit===k.unit&&p.resourceId===k.resourceId&&same(p.sourceTranslation,k.sourceLocalMin)&&p.solidBoxes===res.solidBoxes&&p.floorSupportUncoveredM2===0&&p.shellObstructionHits===0,"original placement mismatch");
      req(!proxy.placements.some(q=>q.id===k.id)&&!pair.pendingPrivateResources.some(q=>q.id===k.id),"cross-kind placement");
      used.add(k.resourceId);
      floors[floor].placements.push({...base,resourceId:k.resourceId,sourceTranslation:p.sourceTranslation,solidBoxes:p.solidBoxes,state:"offline-original-pair"});
    }else{
      req(k.kind==="registered-private-resource"&&hash(k.resource.sourceSha256),"unsupported placement kind");
      const p=pair.pendingPrivateResources.filter(x=>x.id===k.id),q=proxy.placements.filter(x=>x.id===k.id);
      req(p.length===1&&q.length===1&&!pair.placements.some(x=>x.id===k.id),"pending receipt mismatch");
      const a=p[0],b=q[0];
      req(a.assetId===k.resource.assetId&&a.expectedSourceSha256===k.resource.sourceSha256&&b.unit===k.unit&&b.assetId===a.assetId&&b.sourceSha256===a.expectedSourceSha256&&b.meshBytesVerified===false&&b.forwardAxisVerified===false&&b.active===false&&b.shellObstructionHits===0&&same(b.proxyMin,k.sourceLocalMin)&&same(b.proxyMax,k.sourceLocalMin.map((x,i)=>x+k.size[i]))&&vec(b.sourceLocalTranslation)&&b.yawDegrees===k.resource.orientationDegrees,"unverified proxy mismatch");
      floors[floor].placements.push({...base,assetId:a.assetId,expectedSourceSha256:a.expectedSourceSha256,provisionalSourceTranslation:b.sourceLocalTranslation,yawDegrees:b.yawDegrees,state:"blocked-private-mesh-and-forward-axis"});
    }
  }
  req(used.size===5&&floors.G.placements.length===4&&floors.U.placements.length===7,"unused or wrong floor scope");
  const all=[...floors.G.placements,...floors.U.placements],pending=all.filter(p=>p.state.startsWith("blocked")),orig=all.filter(p=>p.state==="offline-original-pair");
  req(pending.length===4&&orig.length===7&&new Set(pending.map(x=>x.expectedSourceSha256)).size===3,"private dependency scope");
  const bytes=(keys,type)=>keys.reduce((n,k)=>n+resources[k][type].bytes,0);
  for(const f of Object.values(floors)){
    f.dependencies=[...new Set(f.placements.filter(p=>p.resourceId).map(p=>p.resourceId))].sort();
    f.originalVisualBytes=bytes(f.dependencies,"visual");f.originalCollisionBytes=bytes(f.dependencies,"collision");
    f.sharedShellDependency=shell.id;f.privateDependencies=[...new Set(f.placements.filter(p=>p.expectedSourceSha256).map(p=>p.expectedSourceSha256))].sort();
  }
  req(bytes(keys,"visual")===23008&&bytes(keys,"collision")===16836&&orig.reduce((n,p)=>n+p.solidBoxes,0)===36,"frozen resource cost mismatch");
  return {schemaVersion:1,mapId:"binational_practice",centerId:"sd-plaza-bonita",candidateId:"shopping-mall-west-fixtures-inactive-v1",bindings:pins,active:false,nativeAccepted:false,deployedRevision:null,ownerId:shell.placementOwner,sharedShell:shell,resources,floors,costs:{uniqueOriginalVisualBytes:bytes(keys,"visual"),uniqueOriginalCollisionBytes:bytes(keys,"collision"),wholeShellVisualBytes:shell.visual.bytes,wholeShellCollisionBytes:shell.collision.bytes,originalPlacementCount:7,proposedSolidBoxes:36,pendingPrivatePlacementCount:4,pendingUniquePrivateResources:3,nativeBodies:null,nativeColliders:null,nativeMemoryBytes:null,nativeTickMs:null,clientFrameMs:null},admission:{allowed:false,required:["actual three private meshes, pivot and forward-axis review","stock, lighting and construction-prop reconciliation","whole-mall static replacement and room/floor residency","native movement and door tests","authenticated multiplayer/reconnect and staging","explicit private activation"]},evidenceClass:"offline resource manifest; serialized bytes only; no runtime acceptance"};
}
function selfTest(pins){
 const keys=["counter","display","styling","nail","wash"];
 const kit={active:false,nativeAccepted:false,deployedRevision:null,resources:{},placements:[]},pair={active:false,nativeAccepted:false,deployedRevision:null,kitReceiptSha256:pins.kit,shellSha256:pins.collision,resources:{},placements:[],pendingPrivateResources:[]},proxy={active:false,nativeAccepted:false,deployedRevision:null,placements:[]},route={active:false,nativeAccepted:false,deployedRevision:null,routes:{},routesPassed:11};
 const h=i=>i.toString(16).padStart(64,"0"),obs=[{id:"shell/visual",sha256:pins.visual,bytes:428587632},{id:"shell/collision",sha256:pins.collision,bytes:8797228}];
 const vs=[4000,4000,4000,4000,7008],cs=[3000,3000,3000,3000,4836],boxes=[2,5,7,4,9];
 keys.forEach((k,i)=>{const v=h(i+1),c=h(i+10);kit.resources[k]={sha256:v,bytes:vs[i],solidBoxes:Array(boxes[i]).fill({})};pair.resources[k]={visualSha256:v,visualBytes:vs[i],collisionSha256:c,collisionBytes:cs[i],boxes:boxes[i]};obs.push({id:k+"/visual",sha256:v,bytes:vs[i]},{id:k+"/collision",sha256:c,bytes:cs[i]})});
 // Seven placements: counter and styling shared; 27 unique boxes + 9 reused = 36.
 const assignments=["counter","display",null,null,"counter","styling","styling","nail","wash",null,null];
 assignments.forEach((key,i)=>{const id="fixture-"+i,unit=i<4?"GW03":"UW03",y=i<4?.012:5.512,lo=[i,y,0],size=[1,1,1];const k={id,unit,floorY:y,sourceLocalMin:lo,size,kind:key?"original-authored-fixture-target":"registered-private-resource"};if(key){k.resourceId=key;pair.placements.push({id,unit,resourceId:key,sourceTranslation:lo,solidBoxes:pair.resources[key].boxes,floorSupportUncoveredM2:0,shellObstructionHits:0})}else{const n=i===10?9:i;const assetId="private-"+n,digest=h(n+20);k.resource={assetId,sourceSha256:digest,orientationDegrees:90};pair.pendingPrivateResources.push({id,assetId,expectedSourceSha256:digest});proxy.placements.push({id,unit,assetId,sourceSha256:digest,meshBytesVerified:false,forwardAxisVerified:false,active:false,shellObstructionHits:0,proxyMin:lo,proxyMax:[i+1,y+1,1],sourceLocalTranslation:lo,yawDegrees:90})}kit.placements.push(k);route.routes[id]={unit,pass:true,targetDistanceM:.4,legs:Array.from({length:3},()=>({pass:true,staticHits:0,fixtureHits:[],uncoveredProjectedFloorM2:0}))}});
 const inputs=[kit,pair,proxy,route,obs],build=a=>buildWestManifest(...a,pins),copy=()=>JSON.parse(JSON.stringify(inputs)),good=build(inputs);
 const reversed=copy();reversed[0].placements.reverse();reversed[4].reverse();
 if(JSON.stringify(good)!==JSON.stringify(build(reversed))||good.floors.G.sharedShellDependency!==good.floors.U.sharedShellDependency||good.admission.allowed!==false)throw Error("determinism/shared-shell contract");
 const controls=[
 ["stale shell",a=>a[4][1].sha256=h(99)],
 ["duplicate observed resource",a=>a[4][2]=a[4][3]],
 ["wrong resource length",a=>a[4][3].bytes++],
 ["stale kit receipt",a=>a[1].kitReceiptSha256=h(99)],
 ["duplicate placement",a=>a[0].placements[1].id=a[0].placements[0].id],
 ["wrong floor",a=>a[0].placements[0].floorY=5.512],
 ["wrong fixture transform",a=>a[1].placements[0].sourceTranslation=[5,5,5]],
 ["route failed",a=>a[3].routes["fixture-0"].legs[0].staticHits=1],
 ["missing route",a=>delete a[3].routes["fixture-0"]],
 ["unverified private marked verified",a=>a[2].placements[0].meshBytesVerified=true],
 ["stale private digest",a=>a[2].placements[0].sourceSha256=h(99)],
 ["premature native acceptance",a=>a[1].nativeAccepted=true],
 ["duplicate pair digest",a=>{a[1].resources.counter.collisionSha256=a[1].resources.display.collisionSha256;a[4].find(x=>x.id==="counter/collision").sha256=a[1].resources.counter.collisionSha256}],
 ["non-finite position",a=>a[0].placements[0].sourceLocalMin[0]=Infinity]];
 for(const [name,mutate] of controls){let a=copy();mutate(a);let rejected=false;try{build(a)}catch{rejected=true}if(!rejected)throw Error("accepted "+name)}
 return {evidence:"synthetic descriptor contract only; not private byte or native verification",negativeControls:controls.map(c=>c[0]),deterministic:true,uniqueOriginalBytes:good.costs.uniqueOriginalVisualBytes+good.costs.uniqueOriginalCollisionBytes,proposedSolidBoxes:good.costs.proposedSolidBoxes,pendingPrivateResources:good.costs.pendingUniquePrivateResources};
}

import {readFileSync,writeFileSync,createReadStream} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const sha=raw=>createHash('sha256').update(raw).digest('hex');
function readBound(path,digest){const raw=readFileSync(path);if(sha(raw)!==digest)throw Error('receipt digest mismatch');return JSON.parse(raw)}
async function measure(id,path){const hash=createHash('sha256');let bytes=0;for await(const chunk of createReadStream(path)){hash.update(chunk);bytes+=chunk.length}return {id,sha256:hash.digest('hex'),bytes}}
if(process.argv[2]==='--self-test') console.log(JSON.stringify(selfTest(pins),null,2));
else {
 const [kitDir,pairDir,proxyPath,routePath,visualPath,collisionPath,out,...rest]=process.argv.slice(2);
 if(!out||rest.length)throw Error('Usage: node prepare_west_runtime_resources.mjs KIT_DIR PAIR_DIR PROXY_JSON ROUTE_JSON SHELL_VISUAL SHELL_COLLISION NEW_PRIVATE_MANIFEST');
 const kit=readBound(join(kitDir,'receipt.json'),pins.kit),pair=readBound(join(pairDir,'receipt.json'),pins.pair),proxy=readBound(proxyPath,pins.proxy),route=readBound(routePath,pins.route);
 const observed=[await measure('shell/visual',visualPath),await measure('shell/collision',collisionPath)];
 for(const key of Object.keys(pair.resources).sort()){
  if(!/^[a-z][a-z0-9-]*$/.test(key))throw Error('invalid resource ID');
  observed.push(await measure(key+'/visual',join(kitDir,key+'.glb')),await measure(key+'/collision',join(pairDir,key+'.collision.glb')));
 }
 const manifest=buildWestManifest(kit,pair,proxy,route,observed,pins);
 const raw=JSON.stringify(manifest,null,2)+'\n';writeFileSync(out,raw,{flag:'wx'});
 console.log(JSON.stringify({manifestSha256:sha(raw),evidence:'exact private input bytes checked offline only',nativeAccepted:false}));
}
