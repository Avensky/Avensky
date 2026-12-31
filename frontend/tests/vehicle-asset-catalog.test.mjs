import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fleetObjectKey, fleetHydrationPlan, loadFleetHydrationPlan, inspectFleetAsset, hydrateFleetAsset, requireLocalCloudOnlyFleet } from '../scripts/hydrate-fleet-assets.mjs';
import { approvedPrivateAssets, fleetSourcePins, metadataRevision, sealRelease, stagingRelease, trackedAssets } from '../scripts/staging-release.mjs';
import {VEHICLE_ASSETS,VEHICLE_ASSET_GROUPS,vehicleModelUrl,vehicleLodUrl,vehicleVariantUrl} from '../src/vehicles/assetCatalog.ts';
const publicRoot=new URL('../public/',import.meta.url);
const publicDir=fileURLToPath(publicRoot);
const plan=loadFleetHydrationPlan();
test('every registered model, LOD and variant has exact approved metadata and valid local residency',()=>{
 const seen=new Set();
 for(const [id,asset] of Object.entries(VEHICLE_ASSETS)){
  assert(VEHICLE_ASSET_GROUPS[asset.group].includes(asset.subgroup));
  const folder=`/models/vehicles/${asset.group}/${asset.subgroup}/${id}/`;
  for(const url of [asset.model,...Object.values(asset.lods),...Object.values(asset.variants)]){
   assert(url.startsWith(folder),url);assert(!seen.has(url),url);seen.add(url);
   const entry=plan.get(url); assert.ok(entry,url);
   const state=inspectFleetAsset(publicDir,entry);
   assert.ok(state==='verified'||state==='pointer'&&!entry.cloudOnly||state==='missing'&&entry.cloudOnly, url+' '+state);
  }
 }
 assert.equal(seen.size,92);
 assert.deepEqual([...plan.keys()].sort(), [...seen].sort());
});
test('every vehicle GLB is registered exactly once, including source and docked variants',()=>{
 const expected=Object.values(VEHICLE_ASSETS).flatMap(a=>[a.model,...Object.values(a.lods),...Object.values(a.variants)]).sort();
 const root=new URL('models/vehicles/',publicRoot);
 const actual=fs.readdirSync(root,{recursive:true}).filter(f=>f.endsWith('.glb')).map(f=>'/models/vehicles/'+f.replaceAll('\\','/')).sort();
 assert.deepEqual([...new Set([...actual,...[...plan.values()].filter(e=>e.cloudOnly).map(e=>e.url)])].sort(),expected);
 // A cloud-only entry must be explicitly retired from Git and ignored locally,
 // while every other registered path must remain tracked. Hydrated bytes stay untracked.
 const cwd=fileURLToPath(new URL('../../',import.meta.url));
 const tracked=execFileSync('git',['ls-files','-z','--','frontend/public/models/vehicles'],{cwd,encoding:'utf8'}).split('\0').filter(p=>p.endsWith('.glb')).map(p=>p.slice('frontend/public'.length)).sort();
 assert.deepEqual(tracked,expected.filter(url=>!plan.get(url).cloudOnly));
 for(const entry of plan.values()) if(entry.cloudOnly){
  assert.doesNotThrow(()=>execFileSync('git',['check-ignore','-q','frontend/public'+entry.url],{cwd}),entry.url);
 }
});
test('cold-join shells keep all three detail levels; missing tiers resolve to the primary model',()=>{
 const seeds=JSON.parse(fs.readFileSync(new URL('../src/vehicles/fleetSeeds.json',import.meta.url)));
 for(const id of Object.keys(seeds))for(const tier of ['near','medium','far']){
  assert(VEHICLE_ASSETS[id].lods[tier]);assert.equal(vehicleLodUrl(id,tier),VEHICLE_ASSETS[id].lods[tier]);
 }
 assert.equal(vehicleLodUrl('hornet-quadcopter','far'),vehicleModelUrl('hornet-quadcopter'));
 assert.match(vehicleVariantUrl('big-e','docked'),/\/big-e\/docked.glb$/);
 assert.throws(()=>vehicleModelUrl('unknown'));assert.throws(()=>vehicleModelUrl('constructor'));assert.throws(()=>vehicleVariantUrl('brz','docked'));
});
test('aircraft and fleet preparation manifests point at registered assets',()=>{
 const known=new Set(Object.values(VEHICLE_ASSETS).flatMap(a=>[a.model,...Object.values(a.lods),...Object.values(a.variants)]));
 const flight=JSON.parse(fs.readFileSync(new URL('models/vehicles/flying/manifest.json',publicRoot)));
 for(const model of flight.models)for(const lod of model.lods)assert(known.has(lod.path),lod.path);
 for(const candidate of flight.candidates)assert(known.has(candidate.path),candidate.path);
 const fleet=JSON.parse(fs.readFileSync(new URL('models/vehicles/fleet/manifest.json',publicRoot)));
 for(const ship of Object.values(fleet.ships))for(const lod of ship.lods)assert(known.has(lod.file),lod.file);
});

function glb() {
 const bytes=Buffer.alloc(24);
 bytes.write('glTF',0);bytes.writeUInt32LE(2,4);bytes.writeUInt32LE(24,8);
 bytes.writeUInt32LE(4,12);bytes.write('JSON',16);bytes.write('{}  ',20);
 return bytes;
}
function fixture(t,{cloudOnly=false}={}){
 const root=fs.mkdtempSync(join(tmpdir(),'fleet-test-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const url='/models/vehicles/flying/drones/test/model.glb', bytes=glb();
 const sha256=createHash('sha256').update(bytes).digest('hex'),size=bytes.length;
 const catalog={assets:{test:{group:'flying',subgroup:'drones',model:url,lods:{},variants:{}}}};
 const approved={[url]:{sha256,size}};
 const plan=fleetHydrationPlan(catalog,approved,cloudOnly?[url]:[]);
 const entry=plan.get(url),file=join(root,url.slice(1));
 const pointer=Buffer.from('version https://git-lfs.github.com/spec/v1\noid sha256:'+sha256+'\nsize '+size+'\n');
 return {root,url,bytes,catalog,approved,plan,entry,file,pointer};
}
test('fleet hydration restores a missing cloud-only payload atomically and reuses exact bytes',t=>{
 const f=fixture(t,{cloudOnly:true});
 assert.equal(inspectFleetAsset(f.root,f.entry),'missing');
 assert.throws(()=>requireLocalCloudOnlyFleet(f.plan,f.root),/need local hydration/);
 assert.equal(hydrateFleetAsset(f.root,f.entry,(_,out)=>fs.writeFileSync(out,f.bytes)),'hydrated');
 assert.deepEqual(fs.readFileSync(f.file),f.bytes);
 assert.equal(inspectFleetAsset(f.root,f.entry),'verified');
 requireLocalCloudOnlyFleet(f.plan,f.root);
 assert.equal(hydrateFleetAsset(f.root,f.entry,()=>assert.fail('cached bytes must not be downloaded')),'cached');
});
test('matching pointer may be hydrated but wrong payload or mismatching local data remains untouched',t=>{
 const f=fixture(t);
 fs.mkdirSync(dirname(f.file),{recursive:true});
 fs.writeFileSync(f.file,f.pointer);
 assert.equal(inspectFleetAsset(f.root,f.entry),'pointer');
 const invalid=Buffer.from(f.bytes);invalid[20]=0;
 assert.throws(()=>hydrateFleetAsset(f.root,f.entry,(_,out)=>fs.writeFileSync(out,invalid)),/SHA-256/);
 assert.deepEqual(fs.readFileSync(f.file),f.pointer);
 assert.equal(hydrateFleetAsset(f.root,f.entry,(_,out)=>fs.writeFileSync(out,f.bytes)),'hydrated');
 fs.writeFileSync(f.file,'local edit');
 assert.throws(()=>hydrateFleetAsset(f.root,f.entry,()=>assert.fail('must not fetch')),/Refusing to overwrite/);
 assert.equal(fs.readFileSync(f.file,'utf8'),'local edit');
});
test('failed download never creates the expected vehicle file',t=>{
 const f=fixture(t,{cloudOnly:true});
 assert.throws(()=>hydrateFleetAsset(f.root,f.entry,(_,out)=>{fs.writeFileSync(out,f.bytes);throw Error('offline');}),/offline/);
 assert.equal(fs.existsSync(f.file),false);
});
test('cloud-only policy cannot permit unknown paths or assets without private metadata',t=>{
 const f=fixture(t);
 assert.throws(()=>fleetHydrationPlan(f.catalog,{},[]),/private metadata/);
 assert.throws(()=>fleetHydrationPlan(f.catalog,f.approved,[f.url+'x']),/Unregistered/);
 assert.throws(()=>fleetHydrationPlan(f.catalog,f.approved,[f.url,f.url]),/policy/);
});

test('symlinked local destination is never hydrated', {skip:process.platform==='win32'}, t=>{
 const f=fixture(t);
 fs.mkdirSync(dirname(f.file),{recursive:true});
 const outside=join(f.root,'sentinel');
 fs.writeFileSync(outside,'leave unchanged');
 fs.symlinkSync(outside,f.file);
 assert.throws(()=>hydrateFleetAsset(f.root,f.entry,()=>assert.fail('must not fetch')),/Unsafe vehicle file/);
 assert.equal(fs.readFileSync(outside,'utf8'),'leave unchanged');
});

test('fleet hydration selects only the exact content-addressed production or staging key',()=>{
 const sha256='a'.repeat(64);
 assert.equal(fleetObjectKey({sha256}),'production/sha256/'+sha256+'/asset');
 assert.equal(fleetObjectKey({sha256},'staging'),'staging/objects/'+sha256);
 assert.throws(()=>fleetObjectKey({sha256},'other'),/Unknown fleet store/);
 assert.throws(()=>fleetObjectKey({sha256:'invalid'},'staging'),/Invalid approved fleet digest/);
});

test('Hornet and aircraft retirement preserves source inventory, prebuilt revision and final staging seal',t=>{
 const url=vehicleModelUrl('hornet-quadcopter');
 // Independent pin from LFS blob 3eed622d, verified by authenticated pilot 52443169726.
 const source={sha256:'b6ab51b102d57bbcaf79cba268a5a9511af376b5d3f3400df2d372cf63d1630a',size:129276};
 const approved=approvedPrivateAssets();
 const pins=fleetSourcePins(approved);
 // Independent copies of the nine LFS pointers on 3f838254, before their retirement.
 const aircraft={
  '/models/vehicles/flying/helicopters/military-helicopter-highpoly/lod-far.glb':{sha256:'d4771b8331a104ca61190b4b0bb735821d5763ccdf1f37940814c0b5d52d19fe',size:7890500},
  '/models/vehicles/flying/helicopters/military-helicopter-highpoly/lod-medium.glb':{sha256:'027dba4eb912d4012021fdc2599f8555ea73271ef28b9ef443a63e15cd438836',size:8287940},
  '/models/vehicles/flying/helicopters/military-helicopter-highpoly/model.glb':{sha256:'f5bbbb27ae4bd735c66735c506f9495c45ce27f5a625065bcdca5ef148869b0d',size:8938548},
  '/models/vehicles/flying/jets/f16/lod-far.glb':{sha256:'4f23992de473376675207b09af277b351b991c008a0e1b702848dbd8abfe9e20',size:10848392},
  '/models/vehicles/flying/jets/f16/lod-medium.glb':{sha256:'1221849896f03b115ac0594c2db5e52dda4a0f6296d0f6d48353f591b56fc990',size:11245620},
  '/models/vehicles/flying/jets/f16/model.glb':{sha256:'bb21f277de4874fa2ce8893005139dadf0d941d78b73f6751907d5dcbfcd65a7',size:11803816},
  '/models/vehicles/flying/jets/rafale/lod-far.glb':{sha256:'b378ba1423ab5144abd956e58a10d2475b5997488dfd8f2f01fa8ba2a98a9ab7',size:10367132},
  '/models/vehicles/flying/jets/rafale/lod-medium.glb':{sha256:'1c525a4e0dc24fdc3b0b5e8e01dbb9380959f1d2e786f953f27721d3b69c3285',size:10915516},
  '/models/vehicles/flying/jets/rafale/model.glb':{sha256:'8ef976189142b190c8c27095aec94f3113a0766b32b690b07699883c0a3a9cb7',size:11643572},
 };
 assert.equal(Object.values(aircraft).reduce((sum,entry)=>sum+entry.size,0),91941036);
 const expected={[url]:source,...aircraft};
 assert.deepEqual(pins,expected);
 assert.deepEqual([...plan.values()].filter(e=>e.cloudOnly).map(e=>e.url).sort(),Object.keys(expected).sort());
 const after=trackedAssets();
 for(const [path,entry] of Object.entries(expected)){
  assert.deepEqual(approved[path],entry,path);
  assert.deepEqual(after[path],entry,path);
 }
 const before={...after,...expected};
 assert.equal(metadataRevision(before),metadataRevision(after));
 assert.equal(sealRelease({assets:before}).id,sealRelease({assets:after}).id);
 const root=fs.mkdtempSync(join(tmpdir(),'fleet-prebuilt-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const oldFile=join(root,'before.json');
 fs.writeFileSync(oldFile,JSON.stringify({source:metadataRevision(before),release:sealRelease({assets:before})}));
 const runtime=stagingRelease();
 for(const [path,entry] of Object.entries(expected)) assert.deepEqual(runtime.assets[path],entry,path);
 // Works also when another reviewed runtime derivative (e.g. Mini) is active.
 assert.deepEqual(stagingRelease(oldFile),runtime);
 const pin={url,...source};
 for(const invalid of [[pin,pin],[{...pin,size:pin.size+1}],[{...pin,sha256:'1'.repeat(64)}],[{...pin,url:'/models/../foreign.glb'}]])
   assert.throws(()=>fleetSourcePins(approved,invalid),/fleet source pin/);
 assert.throws(()=>fleetSourcePins({},[pin]),/fleet source pin/);
});

test('unrelated dev can start offline, packaged local builds require exact hydrated bytes',t=>{
 const f=fixture(t,{cloudOnly:true});
 const warn=t.mock.method(console,'warn',()=>{});
 requireLocalCloudOnlyFleet(f.plan,f.root,'dev');
 assert.equal(warn.mock.callCount(),1);
 assert.ok(warn.mock.calls[0].arguments[0].includes(f.url));
 assert.throws(()=>requireLocalCloudOnlyFleet(f.plan,f.root,'local'),/need local hydration/);
 assert.equal(hydrateFleetAsset(f.root,f.entry,(_,out)=>fs.writeFileSync(out,f.bytes)),'hydrated');
 requireLocalCloudOnlyFleet(f.plan,f.root,'local');
 requireLocalCloudOnlyFleet(f.plan,f.root,'dev');
 assert.equal(warn.mock.callCount(),1);
 fs.writeFileSync(f.file,'broken');
 for(const mode of ['local','dev'])
   assert.throws(()=>requireLocalCloudOnlyFleet(f.plan,f.root,mode),/nonmatching/);
});

test('cloud-only CLI hydrates all ten URLs, reuses them offline and restores one missing tier',
 {skip:process.platform==='win32'},t=>{
 const scratch=fs.mkdtempSync(join(tmpdir(),'fleet-cli-'));
 t.after(()=>fs.rmSync(scratch,{recursive:true,force:true}));
 const write=(path,bytes)=>{
  const file=join(scratch,path);
  fs.mkdirSync(dirname(file),{recursive:true});
  fs.writeFileSync(file,bytes);
 };
 const cli='frontend/scripts/hydrate-fleet-assets.mjs';
 for(const path of [cli,'frontend/scripts/staging-release.mjs','frontend/src/assets/assetPaths.ts'])
  write(path,fs.readFileSync(new URL('../../'+path,import.meta.url)));
 write('frontend/public/models/vehicles/catalog.json',JSON.stringify({assets:VEHICLE_ASSETS}));
 // Keep the real URLs, substituting unique miniature GLBs in a temporary store.
 const approved=approvedPrivateAssets(), rows=[];
 for(const {url,cloudOnly} of plan.values()){
  if(!cloudOnly)continue;
  const json=JSON.stringify({asset:{version:'2.0'},extras:{id:rows.length}}).padEnd(64);
  const bytes=Buffer.alloc(20+json.length);
  bytes.write('glTF');bytes.writeUInt32LE(2,4);bytes.writeUInt32LE(bytes.length,8);
  bytes.writeUInt32LE(json.length,12);bytes.write('JSON',16);bytes.write(json,20);
  const sha256=createHash('sha256').update(bytes).digest('hex');
  approved[url]={sha256,size:bytes.length};
  rows.push({url,...approved[url]});
  write('production/sha256/'+sha256+'/asset',bytes);
 }
 write('frontend/scripts/fleet-cloud-only.json',JSON.stringify(rows));
 write('frontend/scripts/staging-private-asset-catalogs.json','["frontend/scripts/fixture.json"]');
 write('frontend/scripts/fixture.json',JSON.stringify(approved));
 // The child has no inherited credentials or external executables on PATH.
 write('aws',[
  '#!/bin/sh','set -eu',
  '[ "$1 $2 $3 $4 $5" = "s3api get-object --bucket example-fixture --key" ]',
  '[ "$7 $8 $9" = "--region us-west-2 --no-cli-pager" ]',
  '/bin/cp "$6" "${10}"','',
 ].join('\n'));
 fs.chmodSync(join(scratch,'aws'),0o700);
 const run=(...args)=>execFileSync(process.execPath,[cli,...args],{cwd:scratch,env:{PATH:scratch},encoding:'utf8'});
 const fetchAll=()=>run('--cloud-only','--bucket','example-fixture');
 const check=()=>run('--cloud-only','--check');
 assert.throws(check,error=>error.status===1&&error.stdout.includes('unresolved: 10'));
 assert.equal(fetchAll().match(/^hydrated /gm)?.length,10);
 assert.equal(check().match(/^verified /gm)?.length,10);
 assert.equal(run('--cloud-only').match(/^cached /gm)?.length,10);
 const medium=vehicleLodUrl('f16','medium');
 fs.unlinkSync(join(scratch,'frontend/public',medium.slice(1)));
 assert.throws(check,error=>error.status===1&&error.stdout.includes('missing '+medium));
 const restored=run('--vehicle','f16','--bucket','example-fixture');
 assert.equal(restored.match(/^hydrated /gm)?.length,1);
 assert.ok(restored.includes('hydrated '+medium));
 assert.equal(restored.match(/^cached /gm)?.length,2);
 assert.equal(check().match(/^verified /gm)?.length,10);
});
