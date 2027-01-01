import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { build, createServer } from "vite";
import { exactRegionalCatalogs } from "../scripts/exact-regional-catalogs.mts";
import { currentRegionalAssetDependencies, regionalAssetCatalogProjection, regionalCanonical } from "../src/world/regionalManifest.ts";

test("measured catalog fingerprints survive Vite dev and both staging and production builds", async t => {
  const expected = await currentRegionalAssetDependencies();
  const canonical = () => expected.map(row => regionalCanonical(regionalAssetCatalogProjection(row.kind, row.asset)));
  const server = await createServer({ configFile: false, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [exactRegionalCatalogs()], server: { middlewareMode: true, hmr: false, ws: false } });
  try {
    const module = await server.ssrLoadModule("/src/world/regionalManifest.ts");
    assert.deepEqual(await module.currentRegionalAssetDependencies(), expected);
    assert.deepEqual(expected.map(row => module.regionalCanonical(module.regionalAssetCatalogProjection(row.kind, row.asset))), canonical());
  } finally { await server.close(); }

  const entry = "virtual:regional-catalog-parity";
  const source = `import { currentRegionalAssetDependencies, regionalAssetCatalogProjection, regionalCanonical } from "/src/world/regionalManifest.ts";
    globalThis.regionalCatalogParity = currentRegionalAssetDependencies().then(dependencies => ({
      dependencies, canonical: dependencies.map(row => regionalCanonical(regionalAssetCatalogProjection(row.kind, row.asset)))
    }));`;
  let original = 0;
  for (const mode of ["production", "staging"]) {
    const result = await build({ mode, configFile: false, logLevel: "error", plugins: [exactRegionalCatalogs(), {
      name: "regional-catalog-parity-entry", resolveId: id => id === entry ? "\0" + entry : undefined,
      load: id => id === "\0" + entry ? source : undefined,
    }], build: { write: false, minify: true, rollupOptions: { input: entry, output: { format: "iife" } } } });
    const outputs = Array.isArray(result) ? result.flatMap(value => value.output) : result.output;
    const bundle = outputs.find(value => value.type === "chunk" && value.isEntry);
    assert.ok(bundle);
    if (mode === "staging") {
      assert.match(bundle.code, /atob\(/);
      assert.ok(bundle.code.length < original - 500000, "save at least 500 kB before transport compression");
      t.diagnostic("Staging catalog bundle saved " + (original - bundle.code.length) + " characters");
    } else original = bundle.code.length;
    const context = { crypto: globalThis.crypto, TextEncoder, TextDecoder, atob };
    runInNewContext(bundle.code, context);
    const observed = JSON.parse(JSON.stringify(await context.regionalCatalogParity));
    assert.deepEqual(observed.dependencies, expected);
    assert.deepEqual(observed.canonical, canonical(), "every f32 catalog token matches the source, including halfway values");
  }
});

async function verifySurfaces(t, names, minimumSaved, directory = "../../avenlab-server/src/world") {
  const expected = await Promise.all(names.map(async name =>
    (await import(directory + "/" + name + ".json", { with: { type: "json" } })).default));
  const entry = "virtual:palm-surface-parity";
  // File names can contain dashes. Use valid, unique import identifiers.
  const source = names.map((name, i) =>
    `import asset${i} from "${directory}/${name}.json";`).join("\n")
    + "\nglobalThis.palmSurfaces = [" + names.map((_, i) => "asset" + i).join(",") + "];";
  async function bundle(mode) {
    const result = await build({ mode, configFile: false, logLevel: "error",
      plugins: [exactRegionalCatalogs(), {
        name: "palm-parity-entry",
        resolveId: id => id === entry ? new URL("./palm-parity-entry.js", import.meta.url).pathname : undefined,
        load: id => id.endsWith("/palm-parity-entry.js") ? source : undefined,
      }],
      build: { write: false, minify: true, rollupOptions: { input: entry, output: { format: "iife" } } } });
    return [result].flat().flatMap(r => r.output).find(chunk => chunk.type === "chunk" && chunk.isEntry).code;
  }
  const original = await bundle("production");
  const packed = await bundle("staging");
  // Decode into this realm so strict comparison can distinguish -0 from
  // +0 without a lossy second JSON serialization across the VM boundary.
  const context = { TextDecoder, atob, JSON };
  runInNewContext(packed, context);
  assert.deepEqual(Array.from(context.palmSurfaces), expected);
  const saved = Buffer.byteLength(original) - Buffer.byteLength(packed);
  t.diagnostic("Staging surface bundle saved " + saved + " bytes before transport compression");
  assert.ok(saved > minimumSaved);
}

test("Staging preserves both model fit catalogs while saving at least 5 MB", async t => {
  await verifySurfaces(t, ["times-square", "landing-stage-pier"], 5_000_000, "../../avenlab-server/src/assets/models");
});

test("Palm staging surfaces reproduce every native coordinate in a smaller client bundle", async t => {
  await verifySurfaces(t, ["palmRainbow", "palmMain", "palmWalks", "palmLoop", "palmWest", "palmNorth", "palmMedians",
    "palmStreets", "palmStation", "palmCrossing", "palmCycle", "bajaTrail"], 500000);
});

test("Exit 4 road, guides and paint round-trip exactly and save over 200 kB on staging", async t => {
  await verifySurfaces(t, ["palmExit4", "palmExit4Paint"], 200000);
});

test("Palm horizon surveys keep every elevation and save over 350 kB on staging", async t => {
  await verifySurfaces(t, ["miniSanDiegoSurvey", "binationalSurvey"], 350000, "../src/worldBuilder/generation");
});

test("South Bay road sections retain every coordinate in the staging bundle",async t=>{
  await verifySurfaces(t,["southBayRoadSections"],80000,"../src/worldBuilder/roads");
});

test("The staging pavement worker keeps the same Exit 4 terrain and contact heights",async t=>{
  const input="virtual:worker-test";
  async function worker(pack){
    const result=await build({mode:"staging",configFile:false,logLevel:"error",
      plugins:[{name:"worker-entry",resolveId:id=>id===input?"\0"+input:undefined,
        load:id=>id==="\0"+input?'import W from "/src/world/regionalPavement.worker.ts?worker"; globalThis.worker=W;':undefined}],
      worker:{plugins:()=>pack?[exactRegionalCatalogs()]:[]},
      build:{write:false,minify:true,rollupOptions:{input}}});
    const asset=[result].flat().flatMap(r=>r.output).find(chunk=>chunk.fileName.includes("regionalPavement.worker"));
    assert.ok(asset);
    return Buffer.from(asset.source).toString("utf8");
  }
  function run(source){
    let handler,reply;
    const self={addEventListener:(name,callback)=>{if(name==="message")handler=callback;},
      postMessage:message=>{reply=message;}};
    runInNewContext(source,{self,TextDecoder,TextEncoder,atob});
    const surface=new ArrayBuffer(72);
    new Uint8Array(surface,0,8).set(new TextEncoder().encode("AVSURF01"));
    new Uint32Array(surface,8,2).set([3,1]);
    new Float32Array(surface,16,9).set([7705,22,15506,7705,22,15508,7716,22,15506]);
    new Uint32Array(surface,52,3).set([0,1,2]);
    handler({data:{id:1,surface,coastal:true,exit5a:true,crossing:true,west:true,station:true,exit4:true}});
    assert.ok(reply.parts?.[0].positions[1]<11);
    return JSON.stringify(reply.parts);
  }
  const original=await worker(false),packed=await worker(true);
  assert.equal(run(packed),run(original));
  const saved=Buffer.byteLength(original)-Buffer.byteLength(packed);
  t.diagnostic("Pavement worker savings in bytes "+saved);
  assert.ok(saved>500000);
});
