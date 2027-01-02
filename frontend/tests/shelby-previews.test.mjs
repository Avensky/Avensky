import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";
import models from "../scripts/staging-shelby-previews.json" with { type: "json" };
import portraits from "../scripts/staging-road-portraits.json" with { type: "json" };
import { rosterPortraitPath } from "../src/game/preview/vehiclePortraitFrame.ts";

const stock = "review-shelby-gt500-2013", patrol = "review-shelby-gt500-patrol-2013";
const eleanor = "review-shelby-gt500-eleanor-1967";
const picture = row => rosterPortraitPath(row.id);
const pathsFor = row => [row.url,picture(row)];
const ids = rows => rows.map(item => item.id);
const modelIds = ids(models);

async function withRelease(paths,run) {
  const server = await createServer({
    configFile:false, appType:"custom", logLevel:"error", esbuild:{jsx:"automatic"},
    server:{middlewareMode:true, watch:null, hmr:false, ws:false},
    optimizeDeps:{noDiscovery:true, include:[]},
    define:{__STAGING_ASSET_RELEASE__:JSON.stringify(paths && {
      id:"shelby-test", paths:Object.fromEntries(paths.map(path=>[path,true])),
    })},
  });
  try {
    const load = path => server.ssrLoadModule("/src/"+path);
    await run(load);
  } finally { await server.close(); }
}

test("each GT500 preview needs its own approved model and rendered portrait",async()=>{
  assert.deepEqual(modelIds,[stock,patrol,eleanor]);
  const photos = models.map(model=>portraits.find(row=>row.url===picture(model)));
  for (const row of [...models,...photos]) {
    assert.ok(row && Number.isSafeInteger(row.size) && row.size>0);
    assert.match(row.sha256,/^[a-f0-9]{64}$/);
  }
  assert.equal(new Set([...models,...photos].map(row=>row.sha256)).size,2*models.length);
  for (const paths of [null,[],models.map(row=>row.url),models.map(picture),...models.map(pathsFor),
    ...pathsFor(models[2]).map(missing=>models.flatMap(pathsFor).filter(url=>url!==missing))]) {
    await withRelease(paths, async load=>{
      const {shelbyPreviews} = await load("vehicles/shelbyPreviews.ts");
      const expected = models.filter(m=>pathsFor(m).every(url=>paths?.includes(url)));
      assert.deepEqual(ids(shelbyPreviews),ids(expected));
    });
  }
});

test("Eleanor stays separate from both 2013 builds and no Shelby preview grants a driving identity", async()=>{
  await withRelease(models.flatMap(pathsFor),async load=>{
    const {entries,workshopBuilds,hasFleetTrial,initialCatalogPosition} = await load("game/heroes/workshopCatalog.ts");
    const {workshopResults,lawClass} = await load("game/heroes/workshopGroups.ts");
    const {garageTrialCatalog} = await load("game/heroes/garageAccess.ts");
    const {stagingTestVehicle} = await load("vehicles/stagingTestVehicles.ts");
    const list = (query,active,extra={},saved=[]) => ids(workshopResults(entries,"cars",
      {...initialCatalogPosition(), mode:"Make", group:"Ford", query, ...extra},active,saved).results);
    assert.deepEqual(list("2013 Shelby"),[stock]);
    assert.deepEqual(list("GT 500 Patrol"),[patrol]);
    assert.deepEqual(list("Mustang civilian"),[stock]);
    assert.deepEqual(list("1967 Mustang"),[eleanor]);
    assert.deepEqual(list("Eleanor"),[eleanor]);
    assert.deepEqual(list("GT500",patrol,{mode:"Collection",group:"Classics"}),[eleanor]);
    assert.deepEqual(list("GT500 2013",eleanor),[stock]);
    assert.deepEqual(list("Shelby",stock,{access:"trial"}),[]);
    for (const id of modelIds) {
      const rows=workshopBuilds(id);
      assert.deepEqual(ids(rows),id===eleanor ? [eleanor] : [stock,patrol]);
      assert.deepEqual(garageTrialCatalog(rows,["brz"],true),[]);
      assert.ok(rows.every(row=>row.access==="preview" && !lawClass(row)));
      assert.equal(hasFleetTrial(id),false);
      assert.equal(stagingTestVehicle(id),undefined);
      assert.deepEqual(list("GT500",id).sort(),[id===patrol ? patrol : stock,eleanor].sort());
      assert.deepEqual(list("GT500",stock,{favoritesOnly:true},[id]),[id]);
    }
  });
});

test("a changed Shelby GLB fails before the decoder runs", async t=>{
  const row=models[0];
  await withRelease(pathsFor(row),async load=>{
    const {loadTrialPreview} = await load("game/preview/loadTrialPreview.ts");
    const signal=new AbortController().signal;
    await assert.rejects(loadTrialPreview(row.url, signal, "f".repeat(64)), /checksum mismatch/);
    let size=1;
    t.mock.method(globalThis,"fetch",async()=>new Response(new Uint8Array(size)));
    await assert.rejects(loadTrialPreview(row.url,signal),/size mismatch/);
    size=row.size;
    await assert.rejects(loadTrialPreview(row.url,signal),/checksum mismatch/);
  });
});
