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

test('Hornet retirement preserves original source inventory, prebuilt revision and final staging seal',t=>{
 const url=vehicleModelUrl('hornet-quadcopter');
 // Independent pin from LFS blob 3eed622d, verified by authenticated pilot 52443169726.
 const source={sha256:'b6ab51b102d57bbcaf79cba268a5a9511af376b5d3f3400df2d372cf63d1630a',size:129276};
 const approved=approvedPrivateAssets();
 const pins=fleetSourcePins(approved);
 assert.deepEqual(pins,{[url]:source});
 assert.deepEqual(approved[url],source);
 assert.deepEqual([...plan.values()].filter(e=>e.cloudOnly).map(e=>e.url),[url]);
 const after=trackedAssets();
 assert.deepEqual(after[url],source);
 const before={...after,[url]:source};
 assert.equal(metadataRevision(before),metadataRevision(after));
 assert.equal(sealRelease({assets:before}).id,sealRelease({assets:after}).id);
 const root=fs.mkdtempSync(join(tmpdir(),'fleet-prebuilt-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const oldFile=join(root,'before.json');
 fs.writeFileSync(oldFile,JSON.stringify({source:metadataRevision(before),release:sealRelease({assets:before})}));
 const runtime=stagingRelease();
 assert.deepEqual(runtime.assets[url],source);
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
