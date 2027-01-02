import trucks from '../scripts/staging-truck-previews.json' with {type:'json'};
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
test('an older release without the AE86 parts keeps all 37 normalized sources and portrait indices',async t=>{
  const pending=collectApprovedPrivateAssets([catalog]);
  const vite=await createServer({configFile:false,server:{middlewareMode:true,watch:null,hmr:false,ws:false},
    optimizeDeps:{noDiscovery:true,include:[]},define:{__STAGING_ASSET_RELEASE__:JSON.stringify({id:'trials',paths:pending})}});
  t.after(()=>vite.close());
  const {availableFleet}=await vite.ssrLoadModule('/src/game/social/stagingFleet.ts');
  const {vehicleDirectory}=await vite.ssrLoadModule('/src/game/alpha/vehicleDirectory.ts');
  const {roadMetadata}=await vite.ssrLoadModule('/src/vehicles/stagingTestVehicles.ts');
  const fleet=availableFleet();
  const ids=new Set(fleet.map(v=>v.id));
  assert.equal(ids.size,37);
  assert.equal(fleet.length,37);
  assert.deepEqual(fleet,[...fleet].sort((a,b)=>a.label.localeCompare(b.label,'en',{numeric:true})));
  const entries=vehicleDirectory([],fleet,ids);
  for(const [index,row] of catalog.entries()){
    const item=entries.find(v=>v.id===row.id);
    assert.equal(item.access,'trial');
    assert.equal(roadMetadata.get(row.id).index,index);
    assert.ok(item.craft.mass>0 && item.craft.frontAxle>item.craft.rearAxle);
    assert.deepEqual(pending[row.url],{sha256:row.sha256,size:row.size});
  }
  for(const term of ['jeep','racing','wrx','honda','motorcycle'])assert.ok(entries.some(p=>p.terms.includes(term)),term);
  // Road groups pickups with the other drivable road vehicles. Keep the
  // single installed Baja entry and its original fleet launch identity.
  const {workshopOrder,workshopResults}=await vite.ssrLoadModule('/src/game/heroes/workshopGroups.ts');
  const sierra={id:'sierra',vehicle:'sierra',name:'Sierra',role:'support',note:''};
  const road=vehicleDirectory([sierra],fleet,ids).sort(workshopOrder);
  const baja=road.find(item=>item.id==='review-tacoma-baja');
  assert.equal(road.indexOf(baja),road.findIndex(item=>item.hero===sierra)+1);
  assert.equal(baja.access,'trial');
  assert.equal(baja.craft.url,catalog.find(row=>row.id===baja.id).url);
  for(const [category,mode,group,query] of [
    ['all','Class','','Baja concept car'], ['cars','Class','Pickups','Tacoma Baja'],
    ['cars','Make','Toyota','Baja'], ['cars','Collection','Off-road','desert truck'],
    ['cars','Collection','Normalized fleet','Baja'],
  ]) {
    const {results}=workshopResults(road,category,{mode,group,query,access:'',anchor:0});
    assert.deepEqual(results.map(entry=>entry.id),[baja.id],query);
  }
  assert.deepEqual((await review(t,pending)).installedPreviews(),[]);
});
test('the current release offers 34 original normalized sources plus the Miata Base',async t=>{
  const {id,assets:paths}=stagingRelease();
  const vite=await createServer({configFile:false,server:{middlewareMode:true,watch:null,hmr:false,ws:false},
    optimizeDeps:{noDiscovery:true,include:[]},define:{__STAGING_ASSET_RELEASE__:JSON.stringify({id,paths})}});
  t.after(()=>vite.close());
  const {availableFleet}=await vite.ssrLoadModule('/src/game/social/stagingFleet.ts');
  const {roadMetadata}=await vite.ssrLoadModule('/src/vehicles/stagingTestVehicles.ts');
  const {ae86Installed}=await vite.ssrLoadModule('/src/vehicles/ae86Installed.ts');
  assert.equal(ae86Installed,true);
  assert.ok(paths['/textures/vehicles/normalized-portraits.webp']?.size);
  const retired=['review-trueno-ae86-1985','review-trueno-ae86-project-d','review-trueno-ae86-pandem-v1'];
  const active=availableFleet().filter(row=>roadMetadata.has(row.id)).map(row=>row.id);
  assert.equal(active.length,35);
  assert.deepEqual(active.sort(),[...catalog.map(row=>row.id).filter(id=>!retired.includes(id)), 'review-miata-mx5-base'].sort());
  for(const [index,row] of catalog.entries()){
    assert.equal(roadMetadata.get(row.id).index,index);
    assert.equal(roadMetadata.get(row.id).sha256,row.sha256);
    if(retired.includes(row.id))assert.equal(paths[row.url],undefined);
    else assert.deepEqual(paths[row.url],{sha256:row.sha256,size:row.size});
  }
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

test('private paint is reversible and leaves shared factory materials and glass intact',async()=>{
  const {Group,Mesh,MeshStandardMaterial}=await import('three');
  const {applyTrialPaint,finishes}=await import('../src/vehicles/cosmetics/trialFinish.ts');
  const root=new Group(),body=new MeshStandardMaterial(),glass=new MeshStandardMaterial();
  body.name='CarPaint';
  glass.name='Window Glass';
  const painted=new Mesh(undefined,body),windowMesh=new Mesh(undefined,glass);
  root.add(painted,windowMesh);
  for(const finish of Object.keys(finishes)){
    const reset=applyTrialPaint(root,catalog[0].id,{color:'#246ace',finish});
    assert.equal(painted.material.color.getHexString(),'246ace');
    assert.equal(body.color.getHexString(),'ffffff');
    assert.equal(windowMesh.material,glass);
    assert.deepEqual([painted.material.roughness,painted.material.metalness],finishes[finish]);
    reset();
    assert.equal(painted.material,body);
  }
});

test('the private release matches each approved workshop truck', () => {
  const paths = collectApprovedPrivateAssets([trucks]);
  const {assets} = stagingRelease();
  for (const row of trucks) assert.deepEqual(assets[row.url], paths[row.url]);
});

test('only measured workshop vehicles join the released garage fleet and stay out of the marina', async t => {
  const paths = collectApprovedPrivateAssets([trucks]);
  const vite = await createServer({configFile:false, server:{middlewareMode:true,watch:null,hmr:false,ws:false},
    optimizeDeps:{noDiscovery:true,include:[]}, define:{__STAGING_ASSET_RELEASE__:JSON.stringify({id:'trucks',paths})}});
  t.after(()=>vite.close());
  const {installedPreviews} = await vite.ssrLoadModule('/src/game/heroes/normalizedFleet.ts');
  const {availableFleet,availableGarageFleet} = await vite.ssrLoadModule('/src/game/social/stagingFleet.ts');
  const {stagingTestVehicle,workshopMetadata} = await vite.ssrLoadModule('/src/vehicles/stagingTestVehicles.ts');
  const {vehicleDirectory} = await vite.ssrLoadModule('/src/game/alpha/vehicleDirectory.ts');
  const {workshopResults} = await vite.ssrLoadModule('/src/game/heroes/workshopGroups.ts');
  const previews = installedPreviews();
  const fitted = availableGarageFleet();
  const ids = new Set(fitted.map(row=>row.id));
  assert.equal(availableFleet().length, 0);
  assert.equal(fitted.length,15);
  assert.deepEqual(previews.map(row=>row.id),['review-w09-wrecker','review-w09-trx-recovery']);
  for (const row of previews) {
    assert.equal(stagingTestVehicle(row.id),undefined);
    assert.equal(row.access,'preview');
  }
  for (const row of fitted) {
    assert.equal(stagingTestVehicle(row.id),row);
    const model = workshopMetadata.get(row.id);
    assert.deepEqual(row.dimensions,model.dimensions);
    assert.deepEqual(paths[row.url],{sha256:model.sha256,size:model.size});
    assert.ok(row.mass>0 && row.frontAxle>row.rearAxle);
  }
  const entries = [...vehicleDirectory([],fitted,ids),...previews];
  assert.equal(new Set(entries.map(row=>row.id)).size,17);
  const filter={mode:'Class',group:'Work pickups',query:'work truck',access:'trial',anchor:0};
  const utility=workshopResults(entries,'trucks',filter);
  const ford = "review-cars3-ford-f-150-raptor";
  const crew = "review-f150-raptor-crew";
  assert.ok(ids.has(ford) && ids.has(crew), "both wheelbases remain registered");
  assert.equal(utility.results.length,7);
  assert.equal(utility.groups.find(row=>row.value===filter.group).count,7);
  const raptors=group=>group.filter(id=>id===ford || id===crew);
  assert.deepEqual(raptors(utility.results.map(row=>row.id)),[ford]);
  const valley = "review-valley-32";
  assert.equal(entries.filter(item=>item.id===valley).length,1);
  assert.equal(entries.find(item=>item.id===valley).category,"suvs");
  assert(!utility.results.some(item=>item.id===valley));
  for(const section of ["cars","law"]) {
    const search=workshopResults(entries,section,{...filter,group:"",query:"Valley 32"});
    assert.deepEqual(search.results.map(item=>item.id),[valley]);
  }
  const transport = "review-tactical-44";
  assert.equal(entries.filter(item=>item.id===transport).length,1);
  assert.equal(entries.find(item=>item.id===transport).category,"trucks");
  assert.equal(workshopMetadata.get(transport).kind,"Truck");
  assert(!utility.results.some(item=>item.id===transport));
  for (const [section,group] of [["trucks","Service"],["law","Patrol"]]) {
    const search=workshopResults(entries,section,{...filter,group,query:"Sentinel 44"});
    assert.deepEqual(search.results.map(item=>item.id),[transport]);
  }
  const tractor = "review-s730-2016";
  const freight = workshopResults(entries,"trucks",{...filter,group:"Freight",query:"S730"});
  assert.deepEqual(freight.results.map(row=>row.id),[tractor]);
  for(const id of ids) {
    if (id===valley || id===transport || id===tractor || id==="review-vito-ambulance" || id==="review-shvan-92") continue;
    const group = workshopResults(entries,'trucks',filter,id).results.map(row=>row.id);
    assert.ok(group.includes(id));
    assert.deepEqual(raptors(group),[id===crew?crew:ford]);
  }
  assert.equal(workshopResults(entries,'cars',filter).results.length,0);
  delete paths[previews[0].craft.url];
  delete paths[fitted[0].url];
  const partial = await review(t,paths);
  assert.equal(partial.installedPreviews().length,1);
});

test("work pickup paint follows the measured shell through restoration and leaves rescue markings intact", async () => {
  const { Group, Mesh, MeshStandardMaterial } = await import("three");
  const { applyTrialPaint } = await import("../src/vehicles/cosmetics/trialFinish.ts");
  const { workshopTrucks } = await import("../src/vehicles/stagingTestVehicles.ts");
  for (const { id } of workshopTrucks) {
    // The two EMS skins require their printed materials and are tested on their fitted geometry.
    if (id === "review-vito-ambulance" || id === "review-shvan-92") continue;
    const root = new Group();
    const material = new MeshStandardMaterial({name: id === "review-cars3-2021-ram-1500-trx" ? "TRX_Paint" :
      id === "review-s730-2016" ? "carpaint" :
      id === "review-tactical-44" ? "Tactical Paint" :
      id === "review-valley-32" ? "Paint" :
      id === "review-lightbody-85" ? "Lightbody Paint" :
      id === "review-silverado-centennial" ? "CEN_Paint" :
      ["review-colorado-z71","review-f150-raptor-crew","review-cars3-ford-f-150-raptor","review-f450-platinum"].includes(id) ? "Street_Paint" :
      (id === "review-strand-rescue-08" ? "Strand yellow" : "Deep Ocean Blue") + " | Metallic flake + clearcoat"});
    const shell = Array.from({length:15},()=>new Mesh(undefined, material));
    if (id === "review-silverado-centennial") shell.forEach(mesh => { mesh.name = "CEN_Body"; });
    const factory = ["Glass_Window_LightTinted", "Lifeguard paint", "Safety stripe", "Tire_Truck",
      "Light_White_E50.0_", material.name + " trim"].map(name=>new MeshStandardMaterial({name}));
    const trim = factory.map(m=>new Mesh(undefined,m));
    root.add(...shell,...trim);
    const restore = applyTrialPaint(root,id,{color:"#5cbbdc",finish:"Satin"});
    const coat = shell[0].material;
    assert.equal(coat.color.getHexString(),"5cbbdc");
    assert.ok(shell.every(mesh=>mesh.material===coat));
    assert.equal(material.color.getHexString(),"ffffff");
    assert.ok(trim.every((mesh,i)=>mesh.material===factory[i]));
    let disposed = 0;
    coat.addEventListener("dispose",()=>disposed++);
    restore();
    assert.equal(disposed,1);
    assert.ok(shell.every(mesh=>mesh.material===material));
  }
});

// Both exact release pins are required. The normal regional allowlist owns admission.
test('Miata Base requires both release pins and keeps the Modified trial identity',async t=>{
  const pins=JSON.parse(await readFile(new URL('../scripts/staging-miata-base.json',import.meta.url),'utf8'));
  const {assets}=stagingRelease();
  for(const {url,sha256,size} of pins) assert.deepEqual(assets[url],{sha256,size});
  const base=pins.find(row=>row.id==='review-miata-mx5-base');
  const modified=catalog.find(row=>row.id==='review-miata-mx5-mx5');
  for (const rows of [[base],[pins[1]],pins]) {
    const paths=collectApprovedPrivateAssets([[modified],rows]);
    const vite=await createServer({configFile:false,server:{middlewareMode:true,watch:null,hmr:false,ws:false},
      optimizeDeps:{noDiscovery:true,include:[]},define:{__STAGING_ASSET_RELEASE__:JSON.stringify({id:'base',paths})}});
    t.after(()=>vite.close());
    const {availableGarageFleet}=await vite.ssrLoadModule('/src/game/social/stagingFleet.ts');
    const {installedPreviews}=await vite.ssrLoadModule('/src/game/heroes/normalizedFleet.ts');
    const {drivingModelUrl}=await vite.ssrLoadModule('/src/vehicles/drivingModelUrl.ts');
    const {roadMetadata}=await vite.ssrLoadModule('/src/vehicles/stagingTestVehicles.ts');
    const {fleetFamilyId,buildLabel}=await vite.ssrLoadModule('/src/vehicles/fleetFamilies.ts');
    const fleet=availableGarageFleet();
    assert.ok(fleet.some(row=>row.id===modified.id));
    assert.equal(fleet.some(row=>row.id===base.id),rows.length===2);
    assert.ok(!installedPreviews().some(row=>row.id===base.id));
    assert.equal(roadMetadata.get(base.id).sha256,base.sha256);
    assert.equal(fleetFamilyId(base.id),fleetFamilyId(modified.id));
    assert.equal(buildLabel(base.id),'Base');
    assert.equal(buildLabel(modified.id),'Modified');
    if(rows.length===2){
      assert.equal(fleet.find(row=>row.id===base.id).mass,1060);
      assert.equal(drivingModelUrl(base),pins[1].url);
      assert.equal(drivingModelUrl({...base,url:modified.url}),modified.url);
      const prior=roadMetadata.get(base.id);
      roadMetadata.set(base.id,{...prior,sha256:'0'.repeat(64)});
      try{assert.equal(drivingModelUrl(base),base.url);}finally{roadMetadata.set(base.id,prior);}
    }else assert.equal(drivingModelUrl(base),base.url);
  }
});

test("the stock TRX and crew Raptor only use their own verified lighter driving models",async t=>{
  const {default:distance} = await import('../scripts/staging-pickup-distance.json',{with:{type:'json'}});
  assert.deepEqual(distance.map(row=>row.id).sort(),["review-cars3-2021-ram-1500-trx","review-f150-raptor-crew"]);
  for (const far of distance) {
    const stock = trucks.find(t=>t.id===far.id);
    const recovery = trucks.find(t=>t.id==="review-w09-trx-recovery");
    assert.ok(far.size < stock.size);
    const {assets} = stagingRelease();
    assert.deepEqual(assets[far.url],{sha256:far.sha256,size:far.size});
    for (const pair of [[stock],[far],[stock,far]]) {
      const paths=collectApprovedPrivateAssets([[...pair,recovery]]);
      const vite=await createServer({configFile:false,server:{middlewareMode:true,watch:null,hmr:false,ws:false},
        optimizeDeps:{noDiscovery:true,include:[]},define:{__STAGING_ASSET_RELEASE__:JSON.stringify({id:'road',paths})}});
      t.after(()=>vite.close());
      const {drivingModelUrl}=await vite.ssrLoadModule("/src/vehicles/drivingModelUrl.ts");
      assert.equal(drivingModelUrl(stock),pair.length===2?far.url:stock.url);
      assert.equal(drivingModelUrl(recovery),recovery.url);
      assert.equal(drivingModelUrl({...stock,url:recovery.url}),recovery.url);
    }
  }
});
