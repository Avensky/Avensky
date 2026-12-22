import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
import {readFile} from 'node:fs/promises';
import catalog from '../scripts/pending-fleet.json' with {type:'json'};
import {collectApprovedPrivateAssets,stagingRelease} from '../scripts/staging-release.mjs';
import {VEHICLE_ASSETS} from '../src/vehicles/assetCatalog.ts';
import {stagingTestVehicles} from '../src/vehicles/stagingTestVehicles.ts';

test('private staging covers every registered vehicle and authored tier',()=>{
  const {assets}=stagingRelease();
  const urls=new Set(stagingTestVehicles.map(v=>v.url));
  for(const entry of Object.values(VEHICLE_ASSETS)){
    for(const url of [entry.model,...Object.values(entry.lods),...Object.values(entry.variants)])urls.add(url);
  }
  for(const url of urls)assert.ok(assets[url]?.size>0,url);
  console.log('Verified release metadata for',urls.size,'vehicle files');
});

async function review(t,paths){
  const vite=await createServer({configFile:false,server:{middlewareMode:true,watch:null,hmr:false,ws:false},
    optimizeDeps:{noDiscovery:true,include:[]},define:{__STAGING_ASSET_RELEASE__:JSON.stringify({id:'review',paths})}});
  t.after(()=>vite.close());
  return vite.ssrLoadModule('/src/game/heroes/normalizedFleet.ts');
}
test('approved catalog files are searchable previews only',async t=>{
  const pending=collectApprovedPrivateAssets([catalog]);
  assert.equal(Object.keys(pending).length,37);
  const api=await review(t,pending);
  const previews=api.installedPreviews();
  assert.equal(previews.length,37);
  assert.equal(new Set(previews.map(p=>p.id)).size,37);
  for(const item of previews){
    assert.equal(item.access,'preview');
    assert.ok(!stagingTestVehicles.some(v=>v.id===item.id));
  }
  for(const term of ['jeep','racing','wrx','honda','motorcycle'])assert.ok(previews.some(p=>p.terms.includes(term)),term);
});
test('pending previews require exact local bytes and never accept a renamed model',async t=>{
  const api=await review(t,{});
  assert.deepEqual(api.installedPreviews(),[]);
  const row=catalog[0];
  assert.equal(await api.openFleetFiles([new File([new Uint8Array(row.size)],row.url.split('/').pop())]),0);
  if(process.env.FLEET_EXPORTS){
    for(const entry of catalog){
      const file=entry.url.split('/').pop();
      const bytes=await readFile(process.env.FLEET_EXPORTS+'/'+file);
      assert.equal(await api.openFleetFiles([new File([bytes],file)]),1,file);
    }
    assert.equal(api.installedPreviews().length,37);
  }
});
