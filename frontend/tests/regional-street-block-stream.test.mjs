import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

test("Walks, islands and paths load on the same admitted block and unload outside the corridor",async t=>{
  const vite=await createServer({configFile:false,appType:"custom",logLevel:"error",
    server:{middlewareMode:true,hmr:false,watch:null,ws:false},optimizeDeps:{noDiscovery:true,include:[]}});
  t.after(()=>vite.close());
  const {bindPalmInstallation,palmStationInstallations,palmExit4Installations}=await vite.ssrLoadModule("/src/world/regionalSurface.ts");
  const {streamRoadSectors}=await vite.ssrLoadModule("/src/world/roadViewSurface.ts");
  const manifest={version:1,sector_m:160,sectors:{},map_id:"binational_practice",
    map_revision:"60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87",
    manifest_sha256:"d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f",
    collision_sha256:"3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c"};
  const native={...manifest,source:"regional_mixed",exit_5a:true,halted:false,
    palm_crossing:1,palm_avenue:2,palm_north:1,palm_streets:1,palm_west:1,baja_trail:1,palm_rainbow:1};
  const controller=new AbortController(),shown=new Map();
  t.after(()=>controller.abort());
  const prior=bindPalmInstallation(manifest,{native});
  assert.ok(!palmStationInstallations.has(prior));
  const active=bindPalmInstallation(prior,{native:{...native,palm_station:1}});
  assert.ok(palmStationInstallations.has(active));
  assert.ok(!palmStationInstallations.has(bindPalmInstallation(active,{native})));
  assert.ok(!palmStationInstallations.has(bindPalmInstallation(active,{native:{...native,palm_station:1,halted:true}})));
  const stream=streamRoadSectors(active,controller.signal,(k,l)=>shown.set(k,l));
  stream.update(7411,14661);
  assert.ok(shown.get("palm-station").length);
  assert.ok(stream.ready(7411,14661) && stream.ready(7417,14592));
  assert.ok(!stream.ready(7411,14592),"rail bed is not road or platform");
  stream.update(6392,14640);
  assert.ok(stream.ready(6392,14641) && stream.ready(6392,14635) && stream.ready(6392,14627));
  assert.ok(!stream.ready(6400,14635),"outside the north Thermal return");
  stream.update(5560,14666);
  assert.deepEqual(shown.get("palm-station"),[]);
  assert.ok(!stream.ready(7411,14661));
  assert.ok(shown.get("palm-medians").length);
  assert.ok(shown.get("palm-walks").length);
  assert.ok(!stream.ready(4068,13980));
  stream.update(3929,14355);
  assert.ok(shown.get("palm-rainbow").length);
  assert.ok(stream.ready(3929,14355));
  stream.update(4068,13980);
  assert.ok(stream.ready(4068,13980));
  assert.deepEqual(shown.get("palm-medians"),[]);
  stream.update(3125,14650);
  assert.ok(stream.ready(3125,14650));
  assert.deepEqual(shown.get("palm-walks"),[]);
  const pages=()=>[...shown].filter(([k,l])=>k.startsWith("palm-streets:") && l.length);
  stream.update(7358,15474);
  const entry=pages();
  assert.ok(entry.length>0 && entry.length<32);
  assert.ok(stream.ready(7358,15474));
  assert.ok(!stream.ready(7380,15458),"older installations end west of Exit 4");
  assert.ok(!stream.ready(4546,15462));
  const disposed=new Map();
  for(const [,layers] of entry)for(const {geometry} of layers) {
    disposed.set(geometry,0);
    geometry.addEventListener("dispose",()=>disposed.set(geometry,disposed.get(geometry)+1));
  }
  stream.update(7359,15474);
  assert.ok([...disposed.values()].every(n=>n===0));
  stream.update(4546,15462);
  assert.ok(!stream.ready(7358,15474));
  assert.ok(stream.ready(4546,15462));
  assert.ok([...disposed.values()].every(n=>n===1));
  stream.update(0,0);
  assert.equal(pages().length,0);
  assert.deepEqual(shown.get("palm-rainbow"),[]);
  assert.ok(!stream.ready(3125,14650));
  stream.update(5560,14666);
  assert.ok(pages().length);
  controller.abort();
  assert.equal(pages().length,0);
  assert.deepEqual(shown.get("palm-medians"),[]);
  assert.deepEqual(shown.get("palm-walks"),[]);

  const exit={...native,palm_exit4:1};
  const latest=bindPalmInstallation(prior,{native:exit});
  assert.ok(palmExit4Installations.has(latest));
  for(const receipt of [native,{...exit,palm_west:0},{...exit,palm_streets:0},{...exit,halted:true}])
    assert.ok(!palmExit4Installations.has(bindPalmInstallation(latest,{native:receipt})));
  const life=new AbortController();
  t.after(()=>life.abort());
  const live=streamRoadSectors(latest,life.signal,(k,l)=>shown.set(k,l));
  const exits=()=>[...shown].filter(([k,l])=>k.startsWith("palm-exit4:") && l.length);
  live.update(7380,15458);
  assert.ok(live.ready(7380,15458) && live.ready(7358,15474));
  assert.ok(live.ready(7715,15475) && live.ready(7553,15475),"Outer Road and the bridge stream with the return");
  assert.ok(!live.ready(7788,15475),"the avenue ends beyond Outer Road");
  assert.ok(exits().length);
  live.update(4546,15462);
  assert.ok(!live.ready(7380,15458) && !live.ready(7715,15475));
  assert.equal(exits().length,0);
  live.update(7380,15458);
  assert.ok(exits().length);
  life.abort();
  assert.equal(exits().length,0);
});
